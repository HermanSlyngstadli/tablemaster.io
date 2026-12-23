-- Uploaded maps: a private storage bucket for map images.
--
-- An uploaded map is an M entry in the library (source "upload" in its data);
-- its image lives in the `maps` bucket at
--
--   {campaign_id}/{entry_id}/original.webp   the map, as uploaded (converted to WebP)
--   {campaign_id}/{entry_id}/thumb.webp      a small copy for cards
--
-- The first folder is the campaign, so the same owner-only rule as the
-- library decides who can read and write the files. The bucket is private:
-- the app shows images through short-lived signed URLs, so maps stay the GM's.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('maps', 'maps', false, 52428800, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE
    SET public = EXCLUDED.public,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Whether a path in the maps bucket starts with a campaign the caller owns.
-- A first folder that isn't a uuid is refused rather than raising an error.
CREATE OR REPLACE FUNCTION public.owns_map_path(object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN (storage.foldername(object_name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN public.owns_campaign(((storage.foldername(object_name))[1])::uuid)
        ELSE false
    END;
$$;

REVOKE ALL ON FUNCTION public.owns_map_path(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.owns_map_path(text) TO authenticated;

DROP POLICY IF EXISTS "Owners can read their maps" ON storage.objects;
DROP POLICY IF EXISTS "Owners can upload maps" ON storage.objects;
DROP POLICY IF EXISTS "Owners can replace their maps" ON storage.objects;
DROP POLICY IF EXISTS "Owners can delete their maps" ON storage.objects;

CREATE POLICY "Owners can read their maps" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'maps' AND public.owns_map_path(name));

CREATE POLICY "Owners can upload maps" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'maps' AND public.owns_map_path(name));

CREATE POLICY "Owners can replace their maps" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id = 'maps' AND public.owns_map_path(name))
    WITH CHECK (bucket_id = 'maps' AND public.owns_map_path(name));

CREATE POLICY "Owners can delete their maps" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'maps' AND public.owns_map_path(name));
