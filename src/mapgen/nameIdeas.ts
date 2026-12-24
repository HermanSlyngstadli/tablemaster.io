import { buildTables, generateBatch, MarkovTable, normalizeName } from '../nameSynthEngine'
import { PLACES } from '../names/sources'
import { Rng } from './rng'
import { NamingStyle } from './naming'

/*
 * What a culture's names are based on: one to three of the name generator's
 * place styles (Norse, Arabian, Elven…), each with a share. Names come from
 * one Markov table built from all of them, so a culture that is mostly Norse
 * with some Arabian sounds like neither on its own.
 *
 * Every place list holds the same number of names, so a style's share is
 * simply how many times its list goes into the mix.
 */

export type BasisPart = {
    /** A key in the name generator's PLACES. */
    style: string
    /** 1 to 10; shares are relative, so 7 and 3 make 70% and 30%. */
    share: number
}
export type NameBasis = BasisPart[]

export const MAX_BASIS = 3
export const MAX_SHARE = 10

/** The map's own styles are place styles under the same key, but one. */
export const placeStyleKey = (style: NamingStyle) => (style === 'dyr' ? 'norwegianNature' : style)

export const basisFromStyle = (style: NamingStyle): NameBasis => [{ style: placeStyleKey(style), share: MAX_SHARE }]

/** Drops unknown styles and repeats, so an old or hand-edited map still names. */
export const cleanBasis = (basis: NameBasis | undefined | null): NameBasis => {
    const seen = new Set<string>()
    const clean: NameBasis = []
    for (const part of basis ?? []) {
        if (!PLACES[part.style] || seen.has(part.style)) continue
        seen.add(part.style)
        clean.push({ style: part.style, share: Math.min(MAX_SHARE, Math.max(1, Math.round(part.share) || 1)) })
        if (clean.length === MAX_BASIS) break
    }
    return clean
}

export const basisKey = (basis: NameBasis) =>
    cleanBasis(basis)
        .map((p) => `${p.style}:${p.share}`)
        .join(',')

export const sameBasis = (a: NameBasis, b: NameBasis) => basisKey(a) === basisKey(b)

/** Each style with its share as a whole percentage. */
export const basisPercents = (basis: NameBasis) => {
    const clean = cleanBasis(basis)
    const total = clean.reduce((sum, p) => sum + p.share, 0) || 1
    return clean.map((p) => ({
        style: p.style,
        label: PLACES[p.style].label,
        percent: Math.round((p.share / total) * 100),
    }))
}

/** "Norse", or "Norse 70% · Arabian 30%". */
export const basisLabel = (basis: NameBasis) => {
    const parts = basisPercents(basis)
    if (parts.length === 1) return parts[0].label
    return parts.map((p) => `${p.label} ${p.percent}%`).join(' · ')
}

/** The mixed source list: each style's names, as many times as its share. */
export const basisList = (basis: NameBasis): string[] =>
    cleanBasis(basis).flatMap((p) => Array<string[]>(p.share).fill(PLACES[p.style].list).flat())

const tableCache = new Map<string, MarkovTable[]>()

const tablesFor = (basis: NameBasis) => {
    // A single style needs no repeats: shares only matter against each other.
    const clean = cleanBasis(basis)
    const key = clean.length === 1 ? clean[0].style : basisKey(clean)
    let tables = tableCache.get(key)
    if (!tables) {
        tables = buildTables(clean.length === 1 ? PLACES[clean[0].style].list : basisList(clean))
        tableCache.set(key, tables)
    }
    return tables
}

/**
 * Fresh name suggestions in a mix, for naming a kingdom, a new kingdom
 * after a split, or a culture. Unseeded: these are suggestions to pick
 * from, not part of the generated map.
 */
export function nameIdeas(basis: NameBasis, count: number, avoid: string[] = []): string[] {
    if (cleanBasis(basis).length === 0) return []
    const exclude = new Set(avoid.map(normalizeName))
    const { names } = generateBatch(
        tablesFor(basis),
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
 * One name in a mix, from a seeded stream, that isn't in `taken` yet: a
 * redefined culture renames its places and regions with this, so each gets
 * a name of its own that stays the same every time the map is drawn.
 */
export function seededName(basis: NameBasis, rng: Rng, taken: ReadonlySet<string>, maxLen = 11): string | null {
    if (cleanBasis(basis).length === 0) return null
    const { names } = generateBatch(
        tablesFor(basis),
        { order: 3, temperature: 0.9, vowelFactor: 1, harshFactor: 1, rarity: 0, minLen: 4, maxLen, distinct: 0 },
        8,
        [],
        rng
    )
    return names.find((n) => !taken.has(n)) ?? names[0] ?? null
}
