-- Sessions you prepare, their scenes, and the library entries each scene uses.
--
--   session      "Session 4 · The drowned bell", numbered per campaign
--   scene        in order within a session; one ambience (an A entry)
--   scene_entry  the NPCs, locations, maps and shops a scene uses, in order
--
-- Everything carries campaign_id, and every link between tables includes it,
-- so a scene can only use entries from its own campaign's library. Access is
-- the campaign's owner only, like the library.

------------------------------------------------------------------------------
-- session
------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.session (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id uuid NOT NULL REFERENCES public.campaign (id) ON DELETE CASCADE,
    number integer NOT NULL DEFAULT 0 CHECK (number > 0),
    title text NOT NULL DEFAULT '' CHECK (char_length(title) <= 120),
    scheduled_at timestamptz,
    notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 20000),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT session_number_unique UNIQUE (campaign_id, number),
    CONSTRAINT session_id_campaign_unique UNIQUE (id, campaign_id)
);

-- The next number in the campaign. The campaign row is locked first, so two
-- sessions made at the same moment get different numbers.
CREATE OR REPLACE FUNCTION public.assign_session_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM 1 FROM public.campaign WHERE id = NEW.campaign_id FOR UPDATE;
    SELECT coalesce(max(number), 0) + 1 INTO NEW.number
      FROM public.session WHERE campaign_id = NEW.campaign_id;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_session_number() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS session_assign_number ON public.session;
CREATE TRIGGER session_assign_number
    BEFORE INSERT ON public.session
    FOR EACH ROW EXECUTE FUNCTION public.assign_session_number();

-- A session keeps its campaign and number.
CREATE OR REPLACE FUNCTION public.keep_session_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.campaign_id IS DISTINCT FROM OLD.campaign_id OR NEW.number IS DISTINCT FROM OLD.number THEN
        RAISE EXCEPTION 'A session keeps its campaign and number' USING ERRCODE = 'check_violation';
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS session_keep_number ON public.session;
CREATE TRIGGER session_keep_number
    BEFORE UPDATE ON public.session
    FOR EACH ROW EXECUTE FUNCTION public.keep_session_number();

------------------------------------------------------------------------------
-- scene
------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.scene (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL,
    campaign_id uuid NOT NULL,
    position integer NOT NULL DEFAULT 0,
    title text NOT NULL DEFAULT '' CHECK (char_length(title) <= 120),
    notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 20000),
    ambience_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT scene_session_fkey FOREIGN KEY (session_id, campaign_id)
        REFERENCES public.session (id, campaign_id) ON DELETE CASCADE,
    -- Deleting the ambience from the library leaves the scene without one.
    CONSTRAINT scene_ambience_fkey FOREIGN KEY (ambience_id, campaign_id)
        REFERENCES public.library_entry (id, campaign_id) ON DELETE SET NULL (ambience_id),
    CONSTRAINT scene_id_campaign_unique UNIQUE (id, campaign_id)
);

CREATE INDEX IF NOT EXISTS scene_session_idx ON public.scene (session_id, position);
CREATE INDEX IF NOT EXISTS scene_ambience_idx ON public.scene (ambience_id);

-- The ambience has to be an A entry.
CREATE OR REPLACE FUNCTION public.check_scene_ambience()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.ambience_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.library_entry WHERE id = NEW.ambience_id AND category = 'A'
    ) THEN
        RAISE EXCEPTION 'A scene''s ambience must be an ambience (A) entry' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.updated_at := now();
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS scene_check_ambience ON public.scene;
CREATE TRIGGER scene_check_ambience
    BEFORE INSERT OR UPDATE ON public.scene
    FOR EACH ROW EXECUTE FUNCTION public.check_scene_ambience();

------------------------------------------------------------------------------
-- scene_entry
------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.scene_entry (
    scene_id uuid NOT NULL,
    entry_id uuid NOT NULL,
    campaign_id uuid NOT NULL,
    position integer NOT NULL DEFAULT 0,
    PRIMARY KEY (scene_id, entry_id),
    CONSTRAINT scene_entry_scene_fkey FOREIGN KEY (scene_id, campaign_id)
        REFERENCES public.scene (id, campaign_id) ON DELETE CASCADE,
    CONSTRAINT scene_entry_entry_fkey FOREIGN KEY (entry_id, campaign_id)
        REFERENCES public.library_entry (id, campaign_id) ON DELETE CASCADE
);

-- "Where is N12 used?" for the library.
CREATE INDEX IF NOT EXISTS scene_entry_entry_idx ON public.scene_entry (entry_id);

------------------------------------------------------------------------------
-- Access: the campaign's owner
------------------------------------------------------------------------------

ALTER TABLE public.session ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scene ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scene_entry ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.session, public.scene, public.scene_entry FROM anon;

DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['session', 'scene', 'scene_entry'] LOOP
        EXECUTE format('DROP POLICY IF EXISTS "Owners can read" ON public.%I', t);
        EXECUTE format('DROP POLICY IF EXISTS "Owners can add" ON public.%I', t);
        EXECUTE format('DROP POLICY IF EXISTS "Owners can update" ON public.%I', t);
        EXECUTE format('DROP POLICY IF EXISTS "Owners can delete" ON public.%I', t);
        EXECUTE format(
            'CREATE POLICY "Owners can read" ON public.%I FOR SELECT TO authenticated USING (public.owns_campaign(campaign_id))', t);
        EXECUTE format(
            'CREATE POLICY "Owners can add" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.owns_campaign(campaign_id))', t);
        EXECUTE format(
            'CREATE POLICY "Owners can update" ON public.%I FOR UPDATE TO authenticated USING (public.owns_campaign(campaign_id)) WITH CHECK (public.owns_campaign(campaign_id))', t);
        EXECUTE format(
            'CREATE POLICY "Owners can delete" ON public.%I FOR DELETE TO authenticated USING (public.owns_campaign(campaign_id))', t);
    END LOOP;
END;
$$;
