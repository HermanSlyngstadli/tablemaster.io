-- A scene can have several ambiences, and picks the sound effects it uses.
--
--   scene_ambience  the ambiences (A entries) a scene can play, in order. The
--                   first plays when the scene starts; run mode switches
--                   between them. Replaces scene.ambience_id.
--   scene.effects   keys of the soundscape effects the scene offers (see
--                   EFFECTS in src/soundscape/definitions.ts). NULL means all
--                   of them, so existing scenes keep every effect.

------------------------------------------------------------------------------
-- scene_ambience
------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.scene_ambience (
    scene_id uuid NOT NULL,
    entry_id uuid NOT NULL,
    campaign_id uuid NOT NULL,
    position integer NOT NULL DEFAULT 0,
    PRIMARY KEY (scene_id, entry_id),
    CONSTRAINT scene_ambience_scene_fkey FOREIGN KEY (scene_id, campaign_id)
        REFERENCES public.scene (id, campaign_id) ON DELETE CASCADE,
    -- Deleting the ambience from the library takes it off the scene.
    CONSTRAINT scene_ambience_entry_fkey FOREIGN KEY (entry_id, campaign_id)
        REFERENCES public.library_entry (id, campaign_id) ON DELETE CASCADE
);

-- "Where is A3 used?" for the library.
CREATE INDEX IF NOT EXISTS scene_ambience_entry_idx ON public.scene_ambience (entry_id);

-- Only ambience (A) entries.
CREATE OR REPLACE FUNCTION public.check_scene_ambience_entry()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.library_entry WHERE id = NEW.entry_id AND category = 'A') THEN
        RAISE EXCEPTION 'A scene''s ambiences must be ambience (A) entries' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS scene_ambience_check_entry ON public.scene_ambience;
CREATE TRIGGER scene_ambience_check_entry
    BEFORE INSERT OR UPDATE ON public.scene_ambience
    FOR EACH ROW EXECUTE FUNCTION public.check_scene_ambience_entry();

-- Existing scenes keep their ambience, as the first of their list.
INSERT INTO public.scene_ambience (scene_id, entry_id, campaign_id, position)
SELECT id, ambience_id, campaign_id, 0 FROM public.scene WHERE ambience_id IS NOT NULL
ON CONFLICT DO NOTHING;

------------------------------------------------------------------------------
-- scene: drop the single ambience, add effects
------------------------------------------------------------------------------

-- The old trigger checked ambience_id and stamped updated_at; keep the stamp.
DROP TRIGGER IF EXISTS scene_check_ambience ON public.scene;
DROP FUNCTION IF EXISTS public.check_scene_ambience();

CREATE OR REPLACE FUNCTION public.touch_scene()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS scene_touch ON public.scene;
CREATE TRIGGER scene_touch
    BEFORE UPDATE ON public.scene
    FOR EACH ROW EXECUTE FUNCTION public.touch_scene();

ALTER TABLE public.scene DROP COLUMN IF EXISTS ambience_id;

ALTER TABLE public.scene ADD COLUMN IF NOT EXISTS effects text[];
ALTER TABLE public.scene DROP CONSTRAINT IF EXISTS scene_effects_check;
ALTER TABLE public.scene ADD CONSTRAINT scene_effects_check CHECK (
    effects IS NULL
    OR cardinality(effects) = 0
    OR (cardinality(effects) <= 50 AND array_to_string(effects, ',') ~ '^[A-Za-z0-9]{1,40}(,[A-Za-z0-9]{1,40})*$')
);

------------------------------------------------------------------------------
-- Access: the campaign's owner, like the other session tables
------------------------------------------------------------------------------

ALTER TABLE public.scene_ambience ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scene_ambience FROM anon;

DROP POLICY IF EXISTS "Owners can read" ON public.scene_ambience;
DROP POLICY IF EXISTS "Owners can add" ON public.scene_ambience;
DROP POLICY IF EXISTS "Owners can update" ON public.scene_ambience;
DROP POLICY IF EXISTS "Owners can delete" ON public.scene_ambience;
CREATE POLICY "Owners can read" ON public.scene_ambience
    FOR SELECT TO authenticated USING (public.owns_campaign(campaign_id));
CREATE POLICY "Owners can add" ON public.scene_ambience
    FOR INSERT TO authenticated WITH CHECK (public.owns_campaign(campaign_id));
CREATE POLICY "Owners can update" ON public.scene_ambience
    FOR UPDATE TO authenticated USING (public.owns_campaign(campaign_id)) WITH CHECK (public.owns_campaign(campaign_id));
CREATE POLICY "Owners can delete" ON public.scene_ambience
    FOR DELETE TO authenticated USING (public.owns_campaign(campaign_id));
