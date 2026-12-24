import { CellGraph } from './graph'
import { Heights } from './heightmap'
import { Point } from './points'
import { traceBoundaries, smoothPath } from './boundaries'
import { NamingStyle } from './naming'
import { basisFromStyle, cleanBasis, NameBasis } from './nameIdeas'
import { StateLayer } from './states'
import { RegionLayer } from './regions'
import { ProvinceLayer } from './provinces'
import { SettlementSite } from './settlements'

/*
 * What a confirmed map's owner changed about its kingdoms, regions and
 * cultures (design boards 24–26b), and the political map that results.
 *
 * The generated kingdoms, regions and cultures stay as they are; edits sit on
 * top, keyed by their ids, which never change once the map is confirmed (its
 * land and people are locked). A kingdom is the regions assigned to it, so
 * moving a region, merging or splitting only reassigns regions: the land,
 * settlements and kept places stay put.
 *
 * Keys are strings because the edits are stored as JSON.
 */

export type KingdomEdit = {
    name?: string
    /** The settlement cell that's the capital. */
    capital?: number
    /** The N entry that rules it. */
    ruler?: string
    /** The L entry it was kept as. */
    entry?: string
    /** Made by a split or by moving a region to a new kingdom. */
    created?: { style: NamingStyle }
}

export type MapEdits = {
    kingdoms?: Record<string, KingdomEdit>
    /** Which kingdom each moved region now belongs to. */
    provinces?: Record<string, { kingdom?: number }>
    cultures?: Record<string, CultureEdit>
}

export type CultureEdit = {
    name?: string
    /** What its names are based on; replaces `style`. */
    basis?: NameBasis
    /** The single style older maps saved before a culture could mix styles. */
    style?: NamingStyle
    /** A few words on who they are, for the table. */
    about?: string
}

/** The mix a culture was given by hand, or null if it still names as generated. */
export const editedBasis = (edit: CultureEdit | undefined): NameBasis | null => {
    const basis = cleanBasis(edit?.basis)
    if (basis.length > 0) return basis
    return edit?.style ? basisFromStyle(edit.style) : null
}

export interface Kingdom {
    id: number
    name: string
    /** Named by hand or kept, rather than the generated name. */
    named: boolean
    namingStyle: NamingStyle
    color: string
    capital: SettlementSite | null
    ruler: string | null
    entry: string | null
    provinces: number[]
    created: boolean
}

export interface Culture {
    id: number
    name: string
    named: boolean
    /** What its names are based on now. */
    basis: NameBasis
    /** Whether that mix was set by hand. */
    redefined: boolean
    /** The style it was generated with, so a change can be undone. */
    baseStyle: NamingStyle
    about: string | null
    color: string
    provinces: number[]
}

export interface Politics {
    /** cell -> kingdom id, -1 = water or unclaimed */
    owner: Int32Array
    /** Only kingdoms that still hold land, generated first, then created ones. */
    kingdoms: Kingdom[]
    byId: Map<number, Kingdom>
    /** province id -> kingdom id */
    provinceKingdom: number[]
    borders: Point[][]
    cultures: Culture[]
}

const createdColor = (id: number) => `hsl(${(id * 137.5) % 360}, 65%, 50%)`

/** The id a new kingdom gets: one past every kingdom generated or made so far. */
export function nextKingdomId(states: StateLayer, edits: MapEdits): number {
    const ids = [states.states.length - 1, ...Object.keys(edits.kingdoms ?? {}).map(Number)]
    return Math.max(...ids) + 1
}

export function applyEdits(
    graph: CellGraph,
    heights: Heights,
    seaLevel: number,
    states: StateLayer,
    cultures: RegionLayer,
    provinces: ProvinceLayer,
    sites: SettlementSite[],
    edits: MapEdits
): Politics {
    const kingdomEdits = edits.kingdoms ?? {}

    const provinceKingdom = provinces.provinces.map((p) => {
        const moved = edits.provinces?.[p.id]?.kingdom
        return moved ?? p.baseKingdom
    })

    const owner = new Int32Array(graph.cellCount).fill(-1)
    for (let cell = 0; cell < graph.cellCount; cell++) {
        const p = provinces.owner[cell]
        if (p !== -1) owner[cell] = provinceKingdom[p]
    }

    // Settlements by kingdom, biggest first, for picking a capital.
    const tierRank = { city: 0, town: 1, village: 2 } as const
    const sitesIn = new Map<number, SettlementSite[]>()
    for (const site of sites) {
        const k = owner[site.cell]
        if (k === -1) continue
        const list = sitesIn.get(k) ?? []
        list.push(site)
        sitesIn.set(k, list)
    }
    for (const list of sitesIn.values()) list.sort((a, b) => tierRank[a.tier] - tierRank[b.tier])

    const ids = new Set<number>([
        ...states.states.map((s) => s.id),
        ...Object.entries(kingdomEdits)
            .filter(([, e]) => e.created)
            .map(([id]) => Number(id)),
    ])

    const kingdoms: Kingdom[] = []
    for (const id of [...ids].sort((a, b) => a - b)) {
        const own = provinces.provinces.filter((p) => provinceKingdom[p.id] === id).map((p) => p.id)
        if (own.length === 0) continue
        const base = states.states[id]
        const edit = kingdomEdits[id] ?? {}
        const inside = sitesIn.get(id) ?? []
        const capital =
            inside.find((s) => s.cell === edit.capital) ??
            inside.find((s) => s.cell === base?.capital.cell) ??
            inside[0] ??
            null
        kingdoms.push({
            id,
            name: edit.name ?? base?.name ?? 'Unnamed kingdom',
            named: !!edit.name || !!edit.entry,
            namingStyle: edit.created?.style ?? base?.namingStyle ?? 'nordic',
            color: base?.color ?? createdColor(id),
            capital,
            ruler: edit.ruler ?? null,
            entry: edit.entry ?? null,
            provinces: own,
            created: !!edit.created,
        })
    }

    const isLand = (cell: number) => heights[cell] >= seaLevel
    const borders = traceBoundaries(graph, (a, b) => isLand(a) && isLand(b) && owner[a] !== owner[b]).map((path) =>
        smoothPath(path, 1)
    )

    const cultureList: Culture[] = cultures.regions.map((r) => {
        const edit = edits.cultures?.[r.id] ?? {}
        return {
            id: r.id,
            name: edit.name ?? r.name,
            named: !!edit.name,
            basis: editedBasis(edit) ?? basisFromStyle(r.namingStyle),
            redefined: editedBasis(edit) !== null,
            baseStyle: r.namingStyle,
            about: edit.about?.trim() || null,
            color: r.color,
            provinces: provinces.provinces.filter((p) => p.culture === r.id).map((p) => p.id),
        }
    })

    return {
        owner,
        kingdoms,
        byId: new Map(kingdoms.map((k) => [k.id, k])),
        provinceKingdom,
        borders,
        cultures: cultureList,
    }
}

/** Kingdoms that share a land border with this one, for merging. */
export function neighbouringKingdoms(graph: CellGraph, politics: Politics, id: number): number[] {
    const found = new Set<number>()
    for (let cell = 0; cell < graph.cellCount; cell++) {
        if (politics.owner[cell] !== id) continue
        for (const n of graph.neighbors[cell]) {
            const other = politics.owner[n]
            if (other !== -1 && other !== id) found.add(other)
        }
    }
    return [...found]
}

/** The outline of every cell matching `inside`, for drawing a selection. */
export function outline(graph: CellGraph, inside: (cell: number) => boolean): Point[][] {
    return traceBoundaries(graph, (a, b) => inside(a) !== inside(b)).map((path) => smoothPath(path, 1))
}
