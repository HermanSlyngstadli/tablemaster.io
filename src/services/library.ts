import { Database, Json } from '../database-generated.types'
import { supabase } from '../supabaseClient'
import { KeyCategory, KeyedEntry, keyCode } from '../components/keys/keys'

export type LibraryRow = Database['public']['Tables']['library_entry']['Row']

export type NewLibraryEntry = {
    /** Set only when files must be stored under the entry's id before it is saved. */
    id?: string
    campaignId: string
    category: KeyCategory
    name: string
    description?: string | null
    tags?: string[]
    data?: Json
}

export type LibraryEntryChanges = Partial<Pick<LibraryRow, 'name' | 'description' | 'tags' | 'data'>>

/** The tool an entry belongs to, for "Open in …" on its library page. */
export const TOOL_FOR_CATEGORY: Record<KeyCategory, { to: string; label: string }> = {
    N: { to: '/name-generator', label: 'Name generator' },
    L: { to: '/name-generator', label: 'Name generator' },
    M: { to: '/map/fantasy', label: 'Map generator' },
    S: { to: '/shop', label: 'Shops' },
    A: { to: '/soundscape', label: 'Soundscape' },
}

/** Where an entry's "Open" button goes: the exact saved thing where a tool can reopen it. */
export const openLinkFor = (row: LibraryRow): { to: string; label: string } => {
    const category = row.category as KeyCategory
    const tool = (row.data as { tool?: string } | null)?.tool
    const code = keyCode({ category, number: row.number })
    if (tool === 'map-upload') return { to: `/map/view/${code}`, label: 'map' }
    if (tool === 'maps') return { to: `/map/fantasy?open=${code}`, label: 'map' }
    if (tool === 'sounds') return { to: `/soundscape?open=${code}`, label: 'in soundscape' }
    return TOOL_FOR_CATEGORY[category]
}

/** A saved row, in the shape KeyedLink shows. Keyed links open the entry in the library. */
export const toKeyedEntry = (row: LibraryRow): KeyedEntry => {
    const category = row.category as KeyCategory
    return {
        category,
        number: row.number,
        name: row.name,
        to: `/library/${keyCode({ category, number: row.number })}`,
        tags: row.tags,
        description: row.description ?? undefined,
        id: row.id,
    }
}

export const listEntries = async (campaignId: string): Promise<LibraryRow[]> => {
    const { data, error } = await supabase
        .from('library_entry')
        .select('*')
        .eq('campaign_id', campaignId)
        .order('category')
        .order('number')
    if (error) throw new Error(`Couldn't load the library: ${error.message}`)
    return data
}

/** The database gives the entry its key; any number sent is ignored. */
export const createEntry = async (entry: NewLibraryEntry): Promise<LibraryRow> => {
    const { data, error } = await supabase
        .from('library_entry')
        .insert({
            ...(entry.id ? { id: entry.id } : {}),
            campaign_id: entry.campaignId,
            category: entry.category,
            name: entry.name,
            description: entry.description ?? null,
            tags: entry.tags ?? [],
            data: entry.data ?? {},
        })
        .select()
        .single()
    if (error) throw new Error(`Couldn't save to the library: ${error.message}`)
    return data
}

/** A key never changes, so only these fields can be updated. */
export const updateEntry = async (id: string, changes: LibraryEntryChanges): Promise<LibraryRow> => {
    const { data, error } = await supabase.from('library_entry').update(changes).eq('id', id).select().single()
    if (error) throw new Error(`Couldn't update the entry: ${error.message}`)
    return data
}

/** Its key is not handed out again. A shop's S entry takes the shop and its items with it. */
export const deleteEntry = async (id: string): Promise<void> => {
    const { error } = await supabase.from('library_entry').delete().eq('id', id)
    if (error) throw new Error(`Couldn't delete the entry: ${error.message}`)
}

/**
 * The number the next entry in a category will get, for "Saves as L10".
 * A preview: if something else saves first, the entry gets the number after.
 */
export const nextKeyNumber = async (campaignId: string, category: KeyCategory): Promise<number> => {
    const { data, error } = await supabase.rpc('next_library_key', { p_campaign_id: campaignId, p_category: category })
    if (error) throw error
    return data
}

/** Whether an entry matches a search: its key ("n12", "n1"), name, description or tags. */
export const matchesQuery = (entry: Pick<LibraryRow, 'category' | 'number' | 'name' | 'description' | 'tags'>, query: string) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    const code = `${entry.category}${entry.number}`.toLowerCase()
    return (
        code.startsWith(q) ||
        entry.name.toLowerCase().includes(q) ||
        (entry.description ?? '').toLowerCase().includes(q) ||
        entry.tags.some((tag) => tag.toLowerCase().includes(q))
    )
}
