-- Campaign shops: a shop and its S library entry are made together, and keep
-- the same name and description afterwards.
--
-- Example shops (campaign_id IS NULL) are untouched by everything here.

-- ---------------------------------------------------------------------------
-- Create a shop and its S entry in one transaction
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER: the caller's row-level security applies to both inserts,
-- so this only works in a campaign the caller owns.
CREATE OR REPLACE FUNCTION public.create_campaign_shop(
    p_campaign_id uuid,
    p_name text,
    p_description text DEFAULT NULL,
    p_location text DEFAULT NULL,
    p_opening_hours text DEFAULT NULL,
    p_shop_type text DEFAULT NULL
)
RETURNS public.shop
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_entry_id uuid;
    v_shop public.shop;
BEGIN
    INSERT INTO public.library_entry (campaign_id, category, name, description, tags, data)
    VALUES (
        p_campaign_id,
        'S',
        btrim(p_name),
        NULLIF(btrim(p_description), ''),
        CASE WHEN NULLIF(btrim(p_shop_type), '') IS NULL THEN '{}'::text[] ELSE ARRAY[btrim(p_shop_type)] END,
        jsonb_build_object('tool', 'shops')
    )
    RETURNING id INTO v_entry_id;

    INSERT INTO public.shop (campaign_id, library_entry_id, name, description, location, opening_hours, shop_type)
    VALUES (
        p_campaign_id,
        v_entry_id,
        btrim(p_name),
        NULLIF(btrim(p_description), ''),
        NULLIF(btrim(p_location), ''),
        NULLIF(btrim(p_opening_hours), ''),
        NULLIF(btrim(p_shop_type), '')
    )
    RETURNING * INTO v_shop;

    RETURN v_shop;
END;
$$;

REVOKE ALL ON FUNCTION public.create_campaign_shop(uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_campaign_shop(uuid, text, text, text, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Keep names and descriptions in step, whichever side is edited
-- ---------------------------------------------------------------------------
-- Each side only writes when the other differs, so an edit makes one round
-- trip and stops. Both run as the editing user, under row-level security.

CREATE OR REPLACE FUNCTION public.sync_shop_to_entry()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    UPDATE public.library_entry
    SET name = COALESCE(NULLIF(btrim(NEW.name), ''), name),
        description = NEW.description
    WHERE id = NEW.library_entry_id
      AND (name IS DISTINCT FROM COALESCE(NULLIF(btrim(NEW.name), ''), name)
           OR description IS DISTINCT FROM NEW.description);
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS shop_sync_to_entry ON public.shop;
CREATE TRIGGER shop_sync_to_entry
    AFTER UPDATE OF name, description ON public.shop
    FOR EACH ROW
    WHEN (NEW.library_entry_id IS NOT NULL)
    EXECUTE FUNCTION public.sync_shop_to_entry();

CREATE OR REPLACE FUNCTION public.sync_entry_to_shop()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    UPDATE public.shop
    SET name = NEW.name,
        description = NEW.description
    WHERE library_entry_id = NEW.id
      AND (name IS DISTINCT FROM NEW.name OR description IS DISTINCT FROM NEW.description);
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS library_entry_sync_to_shop ON public.library_entry;
CREATE TRIGGER library_entry_sync_to_shop
    AFTER UPDATE OF name, description ON public.library_entry
    FOR EACH ROW
    WHEN (NEW.category = 'S')
    EXECUTE FUNCTION public.sync_entry_to_shop();
