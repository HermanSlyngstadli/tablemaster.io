-- The number the next entry in a category will get, so a tool can say what it
-- is about to save ("Saves as L10 Sunnivik") before it saves.
--
-- Key numbers are never reused, so "highest key in the library + 1" is wrong
-- after a deletion; the counter is the only right answer, and nobody can read
-- it directly. This reads it for the campaign's owner only. It is a preview:
-- if two saves race, the second one gets the number after.

CREATE OR REPLACE FUNCTION public.next_library_key(p_campaign_id uuid, p_category text)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.owns_campaign(p_campaign_id) THEN
        RAISE EXCEPTION 'Not your campaign' USING ERRCODE = '42501';
    END IF;
    RETURN coalesce(
        (SELECT last_number FROM public.campaign_key_counter
          WHERE campaign_id = p_campaign_id AND category = p_category),
        0
    ) + 1;
END;
$$;

REVOKE ALL ON FUNCTION public.next_library_key(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.next_library_key(uuid, text) TO authenticated;
