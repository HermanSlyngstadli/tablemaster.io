-- Campaigns, the library of keyed entries, and shops that belong to a campaign.
--
-- DESIGN.md: everything a game master saves gets a key in its category
-- (N NPCs, L locations, M maps, S shops, A ambience), shown as "N12 Mirandir".
--
--   campaign              owned by one signed-in user
--   library_entry         one row per keyed thing; tool details in `data`
--   campaign_key_counter  hands out key numbers; numbers are never reused
--   shop                  gains campaign_id / library_entry_id; shops without
--                         a campaign stay the public, admin-edited set
--
-- Production already has a prototype `campaign` table (id, name, "user" ->
-- public."user"), with row level security on and no policies, so nothing can
-- reach it through the API. This migration builds on it: it creates the table
-- only where it is missing (local), adds owner_id, and leaves the old "user"
-- column alone. Old rows have no owner, so they stay unreachable.

------------------------------------------------------------------------------
-- campaign
------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.campaign (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL
);

ALTER TABLE public.campaign
    ADD COLUMN IF NOT EXISTS owner_id uuid DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS campaign_owner_id_idx ON public.campaign (owner_id);

ALTER TABLE public.campaign ENABLE ROW LEVEL SECURITY;

-- Owner only, for now. Co-GMs and players would come through a members table.
DROP POLICY IF EXISTS "Owners can read their campaigns" ON public.campaign;
DROP POLICY IF EXISTS "Users can create their own campaigns" ON public.campaign;
DROP POLICY IF EXISTS "Owners can update their campaigns" ON public.campaign;
DROP POLICY IF EXISTS "Owners can delete their campaigns" ON public.campaign;

CREATE POLICY "Owners can read their campaigns" ON public.campaign
    FOR SELECT TO authenticated
    USING (owner_id = (SELECT auth.uid()));

CREATE POLICY "Users can create their own campaigns" ON public.campaign
    FOR INSERT TO authenticated
    WITH CHECK (owner_id = (SELECT auth.uid()));

CREATE POLICY "Owners can update their campaigns" ON public.campaign
    FOR UPDATE TO authenticated
    USING (owner_id = (SELECT auth.uid()))
    WITH CHECK (owner_id = (SELECT auth.uid()));

CREATE POLICY "Owners can delete their campaigns" ON public.campaign
    FOR DELETE TO authenticated
    USING (owner_id = (SELECT auth.uid()));

-- Signed-out visitors never need campaigns.
REVOKE ALL ON public.campaign FROM anon;

-- Used by the policies below. SECURITY DEFINER so it can read campaign without
-- going through campaign's own policies again; it only answers yes or no.
CREATE OR REPLACE FUNCTION public.owns_campaign(target uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.campaign
        WHERE id = target AND owner_id = (SELECT auth.uid())
    );
$$;

-- anon needs it too: the shop read policy calls it, and Postgres may evaluate
-- it even for public shops. Signed out, auth.uid() is null, so it says no.
REVOKE ALL ON FUNCTION public.owns_campaign(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.owns_campaign(uuid) TO anon, authenticated;

------------------------------------------------------------------------------
-- updated_at
------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS campaign_touch_updated_at ON public.campaign;
CREATE TRIGGER campaign_touch_updated_at
    BEFORE UPDATE ON public.campaign
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

------------------------------------------------------------------------------
-- library_entry
------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.library_entry (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id uuid NOT NULL REFERENCES public.campaign (id) ON DELETE CASCADE,
    category char(1) NOT NULL CHECK (category IN ('N', 'L', 'M', 'S', 'A')),
    -- Set by assign_library_key(); whatever the client sends is replaced. The
    -- default only lets clients leave it out (the trigger runs before the check).
    number integer NOT NULL DEFAULT 0 CHECK (number > 0),
    name text NOT NULL CHECK (length(btrim(name)) > 0),
    description text,
    tags text[] NOT NULL DEFAULT '{}',
    -- What the tool needs to recreate the thing: a map's seed and dials,
    -- a soundscape mix, a name's style.
    data jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT library_entry_key_unique UNIQUE (campaign_id, category, number),
    -- Lets shop point at an entry *in the same campaign* (composite FK below).
    CONSTRAINT library_entry_id_campaign_unique UNIQUE (id, campaign_id)
);

ALTER TABLE public.library_entry ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners can read their library" ON public.library_entry;
DROP POLICY IF EXISTS "Owners can add to their library" ON public.library_entry;
DROP POLICY IF EXISTS "Owners can update their library" ON public.library_entry;
DROP POLICY IF EXISTS "Owners can delete from their library" ON public.library_entry;

CREATE POLICY "Owners can read their library" ON public.library_entry
    FOR SELECT TO authenticated
    USING (public.owns_campaign(campaign_id));

CREATE POLICY "Owners can add to their library" ON public.library_entry
    FOR INSERT TO authenticated
    WITH CHECK (public.owns_campaign(campaign_id));

CREATE POLICY "Owners can update their library" ON public.library_entry
    FOR UPDATE TO authenticated
    USING (public.owns_campaign(campaign_id))
    WITH CHECK (public.owns_campaign(campaign_id));

CREATE POLICY "Owners can delete from their library" ON public.library_entry
    FOR DELETE TO authenticated
    USING (public.owns_campaign(campaign_id));

REVOKE ALL ON public.library_entry FROM anon;

------------------------------------------------------------------------------
-- Key numbers
------------------------------------------------------------------------------

-- One row per campaign and category: the last number handed out. Rows are
-- only ever incremented, so a deleted N12 is never handed out again, and an
-- old note that says N12 can't end up meaning someone else.
CREATE TABLE IF NOT EXISTS public.campaign_key_counter (
    campaign_id uuid NOT NULL REFERENCES public.campaign (id) ON DELETE CASCADE,
    category char(1) NOT NULL CHECK (category IN ('N', 'L', 'M', 'S', 'A')),
    last_number integer NOT NULL,
    PRIMARY KEY (campaign_id, category)
);

-- Nobody reads or writes this directly; only assign_library_key() does.
ALTER TABLE public.campaign_key_counter ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_key_counter FROM anon, authenticated;

-- The upsert takes a row lock, so two saves at the same moment get different
-- numbers. If the insert is then refused (someone else's campaign), the whole
-- statement rolls back, the counter included.
CREATE OR REPLACE FUNCTION public.assign_library_key()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.campaign_key_counter AS c (campaign_id, category, last_number)
    VALUES (NEW.campaign_id, NEW.category, 1)
    ON CONFLICT (campaign_id, category)
        DO UPDATE SET last_number = c.last_number + 1
    RETURNING last_number INTO NEW.number;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_library_key() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS library_entry_assign_key ON public.library_entry;
CREATE TRIGGER library_entry_assign_key
    BEFORE INSERT ON public.library_entry
    FOR EACH ROW EXECUTE FUNCTION public.assign_library_key();

-- A key is permanent: an entry can't move campaign, change category or be
-- renumbered. Everything else can change.
CREATE OR REPLACE FUNCTION public.keep_library_key()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.campaign_id IS DISTINCT FROM OLD.campaign_id
        OR NEW.category IS DISTINCT FROM OLD.category
        OR NEW.number IS DISTINCT FROM OLD.number THEN
        RAISE EXCEPTION 'A library entry keeps its key: campaign, category and number cannot change'
            USING ERRCODE = 'check_violation';
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS library_entry_keep_key ON public.library_entry;
CREATE TRIGGER library_entry_keep_key
    BEFORE UPDATE ON public.library_entry
    FOR EACH ROW EXECUTE FUNCTION public.keep_library_key();

------------------------------------------------------------------------------
-- Shops in a campaign
------------------------------------------------------------------------------

-- A campaign's shop is an S entry in its library; the shop row and its items
-- hold the detail. Both columns are empty for the public, admin-edited shops.
ALTER TABLE public.shop
    ADD COLUMN IF NOT EXISTS campaign_id uuid REFERENCES public.campaign (id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS library_entry_id uuid;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shop_library_entry_fkey') THEN
        -- Same campaign as the shop; deleting the S entry deletes the shop.
        ALTER TABLE public.shop
            ADD CONSTRAINT shop_library_entry_fkey
            FOREIGN KEY (library_entry_id, campaign_id)
            REFERENCES public.library_entry (id, campaign_id) ON DELETE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shop_library_entry_unique') THEN
        ALTER TABLE public.shop ADD CONSTRAINT shop_library_entry_unique UNIQUE (library_entry_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shop_campaign_has_entry') THEN
        ALTER TABLE public.shop
            ADD CONSTRAINT shop_campaign_has_entry
            CHECK ((campaign_id IS NULL) = (library_entry_id IS NULL));
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS shop_campaign_id_idx ON public.shop (campaign_id);

-- Items go with their shop. Without this, deleting a shop's S entry (or a
-- whole campaign) fails as soon as the shop has items.
ALTER TABLE public.shop_item DROP CONSTRAINT IF EXISTS shop_items_shop_id_fkey;
ALTER TABLE public.shop_item
    ADD CONSTRAINT shop_items_shop_id_fkey
    FOREIGN KEY (shop_id) REFERENCES public.shop (id) ON DELETE CASCADE;

-- Reading: public shops for everyone, campaign shops for their owner.
DROP POLICY IF EXISTS "Enable read access for all users" ON public.shop;
DROP POLICY IF EXISTS "Public shops and your own campaign's shops" ON public.shop;
CREATE POLICY "Public shops and your own campaign's shops" ON public.shop
    FOR SELECT
    USING (campaign_id IS NULL OR public.owns_campaign(campaign_id));

-- Writing public shops: admins, as before, but only shops without a campaign.
DROP POLICY IF EXISTS "Admins can insert shops" ON public.shop;
DROP POLICY IF EXISTS "Admins can update shops" ON public.shop;
CREATE POLICY "Admins can insert shops" ON public.shop
    FOR INSERT TO authenticated
    WITH CHECK (campaign_id IS NULL AND (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
CREATE POLICY "Admins can update shops" ON public.shop
    FOR UPDATE TO authenticated
    USING (campaign_id IS NULL AND (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    WITH CHECK (campaign_id IS NULL AND (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Writing campaign shops: the campaign's owner.
DROP POLICY IF EXISTS "Owners can add shops to their campaigns" ON public.shop;
DROP POLICY IF EXISTS "Owners can update their campaign shops" ON public.shop;
DROP POLICY IF EXISTS "Owners can delete their campaign shops" ON public.shop;
CREATE POLICY "Owners can add shops to their campaigns" ON public.shop
    FOR INSERT TO authenticated
    WITH CHECK (campaign_id IS NOT NULL AND public.owns_campaign(campaign_id));
CREATE POLICY "Owners can update their campaign shops" ON public.shop
    FOR UPDATE TO authenticated
    USING (campaign_id IS NOT NULL AND public.owns_campaign(campaign_id))
    WITH CHECK (campaign_id IS NOT NULL AND public.owns_campaign(campaign_id));
CREATE POLICY "Owners can delete their campaign shops" ON public.shop
    FOR DELETE TO authenticated
    USING (campaign_id IS NOT NULL AND public.owns_campaign(campaign_id));

-- Items follow their shop: whoever can read the shop can read its items, and
-- whoever can write the shop can write them.
CREATE OR REPLACE FUNCTION public.can_write_shop(target uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.shop s
        WHERE s.id = target
          AND (
              (s.campaign_id IS NULL AND (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
              OR (s.campaign_id IS NOT NULL AND public.owns_campaign(s.campaign_id))
          )
    );
$$;

REVOKE ALL ON FUNCTION public.can_write_shop(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_write_shop(uuid) TO authenticated;

DROP POLICY IF EXISTS "Enable read access for all users" ON public.shop_item;
DROP POLICY IF EXISTS "Items of shops you can see" ON public.shop_item;
-- The subquery runs with the reader's rights, so shop's own read policy decides.
CREATE POLICY "Items of shops you can see" ON public.shop_item
    FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.shop s WHERE s.id = shop_id));

DROP POLICY IF EXISTS "Admins can insert shop items" ON public.shop_item;
DROP POLICY IF EXISTS "Admins can update shop items" ON public.shop_item;
DROP POLICY IF EXISTS "Shop writers can add items" ON public.shop_item;
DROP POLICY IF EXISTS "Shop writers can update items" ON public.shop_item;
DROP POLICY IF EXISTS "Shop writers can delete items" ON public.shop_item;
CREATE POLICY "Shop writers can add items" ON public.shop_item
    FOR INSERT TO authenticated
    WITH CHECK (public.can_write_shop(shop_id));
CREATE POLICY "Shop writers can update items" ON public.shop_item
    FOR UPDATE TO authenticated
    USING (public.can_write_shop(shop_id))
    WITH CHECK (public.can_write_shop(shop_id));
CREATE POLICY "Shop writers can delete items" ON public.shop_item
    FOR DELETE TO authenticated
    USING (public.can_write_shop(shop_id));
