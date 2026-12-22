import { Database } from '../database-generated.types'
import { supabase } from '../supabaseClient'

type Tables = Database['public']['Tables']
export type SessionRow = Tables['session']['Row']
export type SceneRow = Tables['scene']['Row']
export type SceneEntryRow = Tables['scene_entry']['Row']

/** A scene with the library entries it uses, in order. */
export type Scene = SceneRow & { entries: string[] }

/** A session with its scenes in order. */
export type Session = SessionRow & { scenes: Scene[] }

export type SessionChanges = Partial<Pick<SessionRow, 'title' | 'scheduled_at' | 'notes'>>
export type SceneChanges = Partial<Pick<SceneRow, 'title' | 'notes' | 'ambience_id' | 'position'>>

const SESSION_SELECT = '*, scene(*, scene_entry(entry_id, position))'

type RawSession = SessionRow & { scene: (SceneRow & { scene_entry: Pick<SceneEntryRow, 'entry_id' | 'position'>[] })[] }

const toSession = (raw: RawSession): Session => {
    const { scene, ...session } = raw
    return {
        ...session,
        scenes: [...scene]
            .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
            .map(({ scene_entry, ...s }) => ({
                ...s,
                entries: [...scene_entry].sort((a, b) => a.position - b.position).map((e) => e.entry_id),
            })),
    }
}

/** "Session 4 · The drowned bell", or "Session 4" with no title. */
export const sessionTitle = (session: Pick<SessionRow, 'number' | 'title'>) =>
    session.title.trim() ? `Session ${session.number} · ${session.title.trim()}` : `Session ${session.number}`

/** "Scene 2 · The inn", or "Scene 2". Scenes are numbered by position. */
export const sceneTitle = (scene: Pick<SceneRow, 'title'>, index: number) =>
    scene.title.trim() ? `Scene ${index + 1} · ${scene.title.trim()}` : `Scene ${index + 1}`

export const listSessions = async (campaignId: string): Promise<Session[]> => {
    const { data, error } = await supabase
        .from('session')
        .select(SESSION_SELECT)
        .eq('campaign_id', campaignId)
        .order('number')
    if (error) throw new Error(`Couldn't load the sessions: ${error.message}`)
    return (data as unknown as RawSession[]).map(toSession)
}

export const getSession = async (campaignId: string, number: number): Promise<Session | null> => {
    const { data, error } = await supabase
        .from('session')
        .select(SESSION_SELECT)
        .eq('campaign_id', campaignId)
        .eq('number', number)
        .maybeSingle()
    if (error) throw new Error(`Couldn't load the session: ${error.message}`)
    return data ? toSession(data as unknown as RawSession) : null
}

export const createSession = async (campaignId: string, title: string): Promise<SessionRow> => {
    const { data, error } = await supabase
        .from('session')
        .insert({ campaign_id: campaignId, title: title.trim() })
        .select()
        .single()
    if (error) throw new Error(`Couldn't create the session: ${error.message}`)
    return data
}

export const updateSession = async (id: string, changes: SessionChanges): Promise<SessionRow> => {
    const { data, error } = await supabase.from('session').update(changes).eq('id', id).select().single()
    if (error) throw new Error(`Couldn't save the session: ${error.message}`)
    return data
}

export const deleteSession = async (id: string) => {
    const { error } = await supabase.from('session').delete().eq('id', id)
    if (error) throw new Error(`Couldn't delete the session: ${error.message}`)
}

export const createScene = async (session: SessionRow, position: number): Promise<SceneRow> => {
    const { data, error } = await supabase
        .from('scene')
        .insert({ session_id: session.id, campaign_id: session.campaign_id, position })
        .select()
        .single()
    if (error) throw new Error(`Couldn't add the scene: ${error.message}`)
    return data
}

export const updateScene = async (id: string, changes: SceneChanges): Promise<SceneRow> => {
    const { data, error } = await supabase.from('scene').update(changes).eq('id', id).select().single()
    if (error) throw new Error(`Couldn't save the scene: ${error.message}`)
    return data
}

export const deleteScene = async (id: string) => {
    const { error } = await supabase.from('scene').delete().eq('id', id)
    if (error) throw new Error(`Couldn't delete the scene: ${error.message}`)
}

/** Writes the scenes' positions in the given order. */
export const reorderScenes = async (sceneIds: string[]) => {
    const results = await Promise.all(
        sceneIds.map((id, position) => supabase.from('scene').update({ position }).eq('id', id))
    )
    const failed = results.find((r) => r.error)
    if (failed?.error) throw new Error(`Couldn't move the scene: ${failed.error.message}`)
}

export const addSceneEntry = async (scene: SceneRow, entryId: string, position: number) => {
    const { error } = await supabase
        .from('scene_entry')
        .insert({ scene_id: scene.id, entry_id: entryId, campaign_id: scene.campaign_id, position })
    if (error) throw new Error(`Couldn't add it to the scene: ${error.message}`)
}

export const removeSceneEntry = async (sceneId: string, entryId: string) => {
    const { error } = await supabase.from('scene_entry').delete().eq('scene_id', sceneId).eq('entry_id', entryId)
    if (error) throw new Error(`Couldn't remove it from the scene: ${error.message}`)
}

/** Where an entry is used: "Session 4, scene 2", for the library and key previews. */
export const listUsage = async (entryId: string): Promise<{ label: string; to: string }[]> => {
    const [asEntry, asAmbience] = await Promise.all([
        supabase.from('scene_entry').select('scene(id, position, session_id)').eq('entry_id', entryId),
        supabase.from('scene').select('id, position, session_id').eq('ambience_id', entryId),
    ])
    if (asEntry.error) throw new Error(asEntry.error.message)
    if (asAmbience.error) throw new Error(asAmbience.error.message)
    type Ref = { id: string; position: number; session_id: string }
    const scenes = [
        ...(asEntry.data as unknown as { scene: Ref | null }[]).flatMap((r) => (r.scene ? [r.scene] : [])),
        ...(asAmbience.data as Ref[]),
    ]
    if (scenes.length === 0) return []
    const sessionIds = [...new Set(scenes.map((s) => s.session_id))]
    const { data, error } = await supabase
        .from('session')
        .select('id, number, scene(id, position, created_at)')
        .in('id', sessionIds)
    if (error) throw new Error(error.message)
    const uses = new Map<string, { label: string; to: string; order: number }>()
    for (const session of data) {
        const order = [...session.scene].sort(
            (a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at)
        )
        for (const scene of scenes.filter((s) => s.session_id === session.id)) {
            const index = order.findIndex((s) => s.id === scene.id)
            uses.set(scene.id, {
                label: `Session ${session.number}, scene ${index + 1}`,
                to: `/sessions/${session.number}#scene-${index + 1}`,
                order: session.number * 1000 + index,
            })
        }
    }
    return [...uses.values()].sort((a, b) => a.order - b.order).map(({ label, to }) => ({ label, to }))
}
