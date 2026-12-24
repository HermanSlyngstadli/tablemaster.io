import { buildTables, generateBatch, MarkovTable, normalizeName } from '../nameSynthEngine'
import { Rng } from './rng'
import { findNamingStyle, NamingStyle } from './naming'

/*
 * Fresh name suggestions in one of the map's naming styles, for naming a
 * kingdom, a new kingdom after a split, or a culture. Unseeded: these are
 * suggestions to pick from, not part of the generated map.
 */

const tableCache = new Map<NamingStyle, MarkovTable[]>()

const tablesFor = (style: NamingStyle) => {
    let tables = tableCache.get(style)
    if (!tables) {
        tables = buildTables(findNamingStyle(style).corpus)
        tableCache.set(style, tables)
    }
    return tables
}

export function nameIdeas(style: NamingStyle, count: number, avoid: string[] = []): string[] {
    const exclude = new Set(avoid.map(normalizeName))
    const { names } = generateBatch(
        tablesFor(style),
        {
            order: 3,
            temperature: 0.95,
            vowelFactor: 1,
            harshFactor: 1,
            rarity: 0,
            minLen: 4,
            maxLen: 10,
            distinct: 0,
            unique: true,
            naturalEndings: true,
            exclude,
        },
        count,
        []
    )
    return names
}

/**
 * One settlement name in a style, from a seeded stream, that isn't in
 * `taken` yet: a culture's new style renames its places with this, so each
 * gets a name of its own that stays the same every time the map is drawn.
 */
export function seededPlaceName(style: NamingStyle, rng: Rng, taken: ReadonlySet<string>): string | null {
    const { names } = generateBatch(
        tablesFor(style),
        { order: 3, temperature: 0.9, vowelFactor: 1, harshFactor: 1, rarity: 0, minLen: 4, maxLen: 11, distinct: 0 },
        8,
        [],
        rng
    )
    return names.find((n) => !taken.has(n)) ?? names[0] ?? null
}
