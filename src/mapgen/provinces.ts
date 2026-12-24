import { CellGraph } from './graph'
import { Heights } from './heightmap'
import { Point } from './points'
import { Rng } from './rng'
import { partitionTerritory, pickSpreadSeeds } from './territory'
import { traceBoundaries, smoothPath } from './boundaries'
import { NamingStyle, findNamingStyle } from './naming'
import { buildTables, generateBatch } from '../nameSynthEngine'

/*
 * Regions: the pieces a kingdom is made of (design boards 24–26b call them
 * regions; the older "regions" layer is the cultures). They're what moves
 * when a border changes, so a kingdom is always a whole number of them.
 *
 * Each one belongs to the generated kingdom that holds most of its land, and
 * to the culture that holds most of it. Named in that culture's style.
 */

export interface Province {
    id: number
    seedCell: number
    name: string
    namingStyle: NamingStyle
    /** Land cells it covers. */
    size: number
    /** The generated kingdom holding most of it, or -1 when none reaches it. */
    baseKingdom: number
    /** The culture holding most of it, or -1. */
    culture: number
}

export interface ProvinceLayer {
    owner: Int32Array // cell -> province id, -1 = water
    provinces: Province[]
    borders: Point[][]
}

/** About six regions to a kingdom, within reason. */
export const provinceCountFor = (kingdoms: number) => Math.min(60, Math.max(8, kingdoms * 6))

function majority(cells: number[], owner: Int32Array): number {
    const counts = new Map<number, number>()
    for (const cell of cells) {
        const id = owner[cell]
        if (id === -1) continue
        counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    let best = -1
    let bestCount = 0
    for (const [id, n] of counts) {
        if (n > bestCount) {
            best = id
            bestCount = n
        }
    }
    return best
}

export function generateProvinces(
    graph: CellGraph,
    heights: Heights,
    seaLevel: number,
    rng: Rng,
    count: number,
    kingdomOwner: Int32Array,
    cultureOwner: Int32Array,
    cultureStyles: NamingStyle[]
): ProvinceLayer {
    const isLand = (cell: number) => heights[cell] >= seaLevel
    const seeds = pickSpreadSeeds(graph, isLand, count, rng)
    if (seeds.length === 0) return { owner: new Int32Array(graph.cellCount).fill(-1), provinces: [], borders: [] }

    const owner = partitionTerritory(graph, heights, seaLevel, seeds, { mountainPenalty: 0.8 })

    const cellsOf: number[][] = seeds.map(() => [])
    for (let cell = 0; cell < graph.cellCount; cell++) if (owner[cell] !== -1) cellsOf[owner[cell]].push(cell)

    const used = new Set<string>()
    const provinces: Province[] = seeds.map((seedCell, id) => {
        const culture = majority(cellsOf[id], cultureOwner)
        const namingStyle = (culture !== -1 && cultureStyles[culture]) || 'nordic'
        const tables = buildTables(findNamingStyle(namingStyle).corpus)
        const names = generateBatch(
            tables,
            {
                order: 3,
                temperature: 0.95,
                vowelFactor: 1,
                harshFactor: 1,
                rarity: 0,
                minLen: 4,
                maxLen: 9,
                distinct: 0,
            },
            4,
            [],
            rng
        ).names
        const name = names.find((n) => !used.has(n)) ?? names[0] ?? `Region ${id + 1}`
        used.add(name)
        return {
            id,
            seedCell,
            name,
            namingStyle,
            size: cellsOf[id].length,
            baseKingdom: majority(cellsOf[id], kingdomOwner),
            culture,
        }
    })

    const borders = traceBoundaries(graph, (a, b) => isLand(a) && isLand(b) && owner[a] !== owner[b]).map((path) =>
        smoothPath(path, 1)
    )

    return { owner, provinces, borders }
}
