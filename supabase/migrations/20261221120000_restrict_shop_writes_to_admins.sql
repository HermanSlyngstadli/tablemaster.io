-- Restrict writes on shop and shop_item to admins.
--
-- 20241229100000 opened INSERT/UPDATE to every authenticated user as a POC.
-- With Google sign-up open, that meant anyone on the internet could edit
-- shops. Reads stay public.
--
-- "Admin" is read from app_metadata, which only the service role can change.
-- (user_metadata is editable by the user themselves, so it must never be
-- trusted for authorization.)
--
-- BEFORE APPLYING: give your own account the role, or you lock yourself out:
--
--   update auth.users
--   set raw_app_meta_data = raw_app_meta_data || '{"role": "admin"}'::jsonb
--   where email = '<your email>';
--
-- Then sign out and in again so your token carries the new claim.

DROP POLICY IF EXISTS "Enable insert access for authenticated users" ON "public"."shop";
DROP POLICY IF EXISTS "Enable update access for authenticated users" ON "public"."shop";
DROP POLICY IF EXISTS "Enable insert access for authenticated users" ON "public"."shop_item";
DROP POLICY IF EXISTS "Enable update access for authenticated users" ON "public"."shop_item";

-- Older admin policies based on user_metadata may still exist in some
-- environments; they are just as unsafe, so remove them too.
DROP POLICY IF EXISTS "Enable insert access for admins only (metadata)" ON "public"."shop";
DROP POLICY IF EXISTS "Enable update access for admins only (metadata)" ON "public"."shop";
DROP POLICY IF EXISTS "Enable insert access for admins only (metadata)" ON "public"."shop_item";
DROP POLICY IF EXISTS "Enable update access for admins only (metadata)" ON "public"."shop_item";

CREATE POLICY "Admins can insert shops" ON "public"."shop"
    FOR INSERT TO authenticated
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

CREATE POLICY "Admins can update shops" ON "public"."shop"
    FOR UPDATE TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

CREATE POLICY "Admins can insert shop items" ON "public"."shop_item"
    FOR INSERT TO authenticated
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

CREATE POLICY "Admins can update shop items" ON "public"."shop_item"
    FOR UPDATE TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
