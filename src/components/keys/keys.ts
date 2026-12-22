/*
 * Keys (DESIGN.md, "The Annotated Module"): everything a game master saves gets
 * a key in its own category, like an adventure module's room numbers. N12 is
 * the twelfth NPC, and it shows as a keyed link wherever it appears.
 */

export type KeyCategory = 'N' | 'L' | 'M' | 'S' | 'A'

export const KEY_CATEGORIES: Record<KeyCategory, { singular: string; plural: string }> = {
    N: { singular: 'NPC', plural: 'NPCs' },
    L: { singular: 'Location', plural: 'Locations' },
    M: { singular: 'Map', plural: 'Maps' },
    S: { singular: 'Shop', plural: 'Shops' },
    A: { singular: 'Ambience', plural: 'Ambiences' },
}

/** What a keyed link needs to show itself and its preview. */
export type KeyedEntry = {
    category: KeyCategory
    number: number
    name: string
    /** Where the link goes: the entry in the library, or the tool that made it. */
    to: string
    tags?: string[]
    /** One line; longer text is cut off in the preview. */
    description?: string
    /** Where the entry is used, such as "Session 3, scene 2". */
    usedIn?: string[]
    /** The library entry's id; with it, the preview looks up where it is used. */
    id?: string
}

/** "N12" */
export const keyCode = (entry: Pick<KeyedEntry, 'category' | 'number'>) => `${entry.category}${entry.number}`

/** "NPC 12, Mirandir": what a screen reader reads. */
export const keyAccessibleName = (entry: Pick<KeyedEntry, 'category' | 'number' | 'name'>) =>
    `${KEY_CATEGORIES[entry.category].singular} ${entry.number}, ${entry.name}`
