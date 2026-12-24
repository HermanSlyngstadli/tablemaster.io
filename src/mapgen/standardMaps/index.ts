import { createNoise2D } from 'simplex-noise'
import { CellGraph } from '../graph'
import { Heights } from '../heightmap'
import { Rng } from '../rng'
import { Settlement, SettlementSite, SettlementTier } from '../settlements'
import { makonosTrace } from './makonosTrace'
import { piratTrace } from './piratTrace'

/*
 * Standard maps: hand-drawn maps remade as Voronoi maps. Each was traced
 * once from its drawing (scripts/mapTemplates/trace.mjs) into where its
 * land, lakes, rivers and mountains are; the generator raises its heights
 * from that instead of from noise, then carves and colours it as usual
 * (see heightsFromStandard in heightmap.ts). Its named places come from the
 * drawing, in place of generated settlements.
 */

export type StandardMapName = 'makonos' | 'pirat'

export interface StandardPlace {
    name: string
    /** Where it's drawn, in map units. */
    x: number
    y: number
    tier: SettlementTier
}

export interface StandardMap {
    title: string
    /** Map units. */
    width: number
    height: number
    cellCount: number
    /**
     * How far from the equator the map's top and bottom edges lie, from 0
     * (equator) to 1 (pole): a region, not a whole world, so its climate is
     * the climate of its place.
     */
    latitudes: [number, number]
    trace: { cols: number; rows: number; data: string }
    places: StandardPlace[]
    /** The seed its cells are laid out from: a standard map is always the same map. */
    seed: number
    /** How many rivers it shows to begin with (RenderOptions.riverDensity): about as many as the drawing. */
    riverDensity: number
}

/** Places as read off a drawing: name, x and y in the drawing's pixels, tier. */
type DrawnPlace = [string, number, number, SettlementTier?]

const placesFrom = (drawn: DrawnPlace[], scale: number): StandardPlace[] =>
    drawn.map(([name, x, y, tier]) => ({ name, x: x * scale, y: y * scale, tier: tier ?? 'town' }))

// Makonos, read off the drawing at 600 x 600 (temples are cities); Baltrion
// and Karleon are from the campaign's own markers.
const MAKONOS_PLACES: DrawnPlace[] = [
    ['Thisavro', 240, 48, 'city'],
    ['Therint', 193, 168, 'city'],
    ['Calthos', 42, 240, 'city'],
    ['Merseus', 333, 193, 'city'],
    ['Corias', 472, 272, 'city'],
    ['Arfallos', 213, 390, 'city'],
    ['Melia', 488, 425, 'city'],
    ['Fort Giort', 303, 470],
    ['Kastorias', 205, 108],
    ['Tharsos', 275, 165],
    ['Prespa', 402, 252],
    ['Limnios', 420, 470],
    ['Baltrion', 273, 248],
    ['Karleon', 350, 435],
]

// Pirat, read off the drawing at 1200 x 614; the names in bold are cities.
const PIRAT_PLACES: DrawnPlace[] = [
    ['Villitor', 365, 210, 'city'],
    ['Asta Gryl', 268, 320, 'city'],
    ['Lyrion', 200, 422, 'city'],
    ['Skipet', 250, 477, 'city'],
    ["Khand'a'kuun", 195, 532, 'city'],
    ['Glitri', 535, 372, 'city'],
    ['Vindelvy', 620, 450, 'city'],
    ['Luxember', 715, 248, 'city'],
    ['Burrevalla', 830, 277, 'city'],
    ['Ankreal', 840, 113, 'city'],
    ['Orien', 775, 563, 'city'],
    ['Simlien', 988, 503, 'city'],
    ['Sarto', 1155, 272, 'city'],
    ['Kapp Hogger', 380, 75],
    ['Kampang', 425, 103],
    ['Ullang', 432, 120],
    ['Bastum', 462, 138],
    ['Fleiner', 330, 175],
    ['Sprna', 470, 185],
    ['Halve Herre', 500, 200],
    ['Lillevill', 420, 200],
    ['Sokna', 463, 215],
    ['Wylden', 468, 228],
    ['Argna', 515, 210],
    ['Argraf', 583, 198],
    ['Prinsglo', 590, 240],
    ['Lynden', 478, 250],
    ['Ravel', 530, 255],
    ['Bellegrin', 478, 285],
    ['Kuyti', 283, 280],
    ['Fure', 178, 315],
    ['Ferd', 152, 333],
    ['Katazal', 45, 385],
    ['Håp', 522, 293],
    ['Regel', 600, 285],
    ['Iva', 467, 310],
    ['Malmir', 490, 335],
    ['Aula', 530, 345],
    ['Djupet', 590, 348],
    ['Sordi', 390, 352],
    ['Oven', 452, 355],
    ['Himmelvern', 585, 368],
    ['Ivrell', 480, 383],
    ['Raleik', 400, 393],
    ['Gildi', 350, 405],
    ['Helgenleik', 400, 410],
    ['Skarr', 280, 400],
    ['Marr', 288, 447],
    ['Brivi', 458, 458],
    ['Dønner', 528, 428],
    ['Buk', 525, 465],
    ['Blekk', 565, 480],
    ['Tress', 340, 503],
    ['Trongraven', 420, 515],
    ['Dryber', 527, 507],
    ['Ross', 130, 563],
    ['Sorgna', 527, 555],
    ['Larki', 603, 519],
    ['Rafnau', 845, 125],
    ['Søndersang', 890, 122],
    ['Brast', 945, 108],
    ['Devrin', 772, 142],
    ['Borgraf', 650, 158],
    ['Kavlang', 728, 172],
    ['Myla', 862, 155],
    ['Vanske', 920, 163],
    ['Lasten', 965, 152],
    ['Prygel', 1023, 133],
    ['Kapp Lei', 1095, 115],
    ['Kronry', 790, 186],
    ['Ritt', 840, 185],
    ['Fort Freden', 890, 178],
    ['Torntyde', 935, 190],
    ['Gildegral', 1000, 190],
    ['Nisdra', 1060, 192],
    ['Ly', 708, 202],
    ['Evembra', 658, 215],
    ['Fort Råte', 870, 208],
    ['Fort Rosen', 920, 210],
    ['Killengral', 980, 213],
    ['Robbo', 1112, 220],
    ['Vingo', 1107, 235],
    ['Vinkel', 1042, 240],
    ['Tvilling', 812, 222],
    ['Fort Dolken', 872, 247],
    ['Fort Slurken', 995, 260],
    ['Damsvang', 755, 255],
    ['Slire', 773, 277],
    ['Aldra', 1060, 268],
    ['Robel', 658, 255],
    ['Jarni', 640, 300],
    ['Skjelve', 690, 310],
    ['Fatagrav', 983, 300],
    ['Gnivel', 925, 318],
    ['Armerand', 782, 322],
    ['Mallerand', 865, 325],
    ['Silbra', 1163, 325],
    ['Fillern', 730, 350],
    ['Magermann', 630, 355],
    ['Hyrst', 888, 370],
    ['Mørderens Mjød', 990, 370],
    ['Skremsel', 670, 385],
    ['Trasthal', 785, 378],
    ['Svilger', 705, 398],
    ['Transobra', 1163, 385],
    ['Oldehvelv', 600, 412],
    ['Syv Skrønt', 780, 428],
    ['Snes', 704, 447],
    ['Sats', 665, 457],
    ['Vulin', 850, 468],
    ['Tie', 773, 487],
    ['Monthal', 655, 517],
    ['Sullna', 708, 528],
    ['Zi Or', 715, 588],
]

export const STANDARD_MAPS: Record<StandardMapName, StandardMap> = {
    makonos: {
        title: 'Makonos',
        width: 1100,
        height: 1100,
        cellCount: 9500,
        latitudes: [0.47, 0.42],
        trace: makonosTrace,
        seed: 61803,
        riverDensity: 3,
        places: placesFrom(MAKONOS_PLACES, 1100 / 600),
    },
    pirat: {
        title: 'Pirat',
        width: 1600,
        height: 819,
        cellCount: 10000,
        latitudes: [0.6, 0.38],
        trace: piratTrace,
        seed: 31415,
        riverDensity: 3,
        places: placesFrom(PIRAT_PLACES, 1600 / 1200),
    },
}

/** What the drawing says at each point of its trace grid. */
export interface StandardGrid {
    cols: number
    rows: number
    land: Uint8Array
    lake: Uint8Array
    river: Uint8Array
    /** 0 to 1. */
    mountain: Float32Array
}

const decoded = new Map<StandardMapName, StandardGrid>()

export function standardGrid(name: StandardMapName): StandardGrid {
    const cached = decoded.get(name)
    if (cached) return cached
    const { cols, rows, data } = STANDARD_MAPS[name].trace
    const binary = atob(data)
    const n = cols * rows
    const grid: StandardGrid = {
        cols,
        rows,
        land: new Uint8Array(n),
        lake: new Uint8Array(n),
        river: new Uint8Array(n),
        mountain: new Float32Array(n),
    }
    let i = 0
    for (let k = 0; k + 1 < binary.length; k += 2) {
        const value = binary.charCodeAt(k)
        const run = binary.charCodeAt(k + 1)
        for (let r = 0; r < run && i < n; r++, i++) {
            grid.land[i] = value & 1
            grid.lake[i] = (value >> 1) & 1
            grid.river[i] = (value >> 2) & 1
            grid.mountain[i] = (value >> 3) / 31
        }
    }
    decoded.set(name, grid)
    return grid
}

// --- Raising the land -------------------------------------------------------------

/** What the drawing says at a point on the map, read off its trace grid. */
function sampler(map: StandardMap, grid: StandardGrid) {
    const sx = grid.cols / map.width
    const sy = grid.rows / map.height
    const at = (x: number, y: number) => {
        const gx = Math.min(grid.cols - 1, Math.max(0, Math.floor(x * sx)))
        const gy = Math.min(grid.rows - 1, Math.max(0, Math.floor(y * sy)))
        return gy * grid.cols + gx
    }
    /** Mountainousness, bilinear between the grid's points. */
    const mountain = (x: number, y: number) => {
        const fx = Math.min(grid.cols - 1, Math.max(0, x * sx - 0.5))
        const fy = Math.min(grid.rows - 1, Math.max(0, y * sy - 0.5))
        const x0 = Math.floor(fx),
            y0 = Math.floor(fy)
        const x1 = Math.min(grid.cols - 1, x0 + 1),
            y1 = Math.min(grid.rows - 1, y0 + 1)
        const tx = fx - x0,
            ty = fy - y0
        const m = grid.mountain
        const top = m[y0 * grid.cols + x0] * (1 - tx) + m[y0 * grid.cols + x1] * tx
        const bottom = m[y1 * grid.cols + x0] * (1 - tx) + m[y1 * grid.cols + x1] * tx
        return top * (1 - ty) + bottom * ty
    }
    return { at, mountain }
}

const COAST_RISE = 15 // how far lowland climbs above the sea, far from it
const COAST_REACH = 110 // map units over which it does
const MOUNTAIN_RISE = 56
const SWELL = 6

/**
 * The cells' heights, from the drawing: land where it's drawn, rising
 * gently from the coast, with mountains where it's hatched, and a little
 * noise in the mountains so no two ranges are alike. The fine grid then
 * cuts the drawn rivers and keeps the drawn lakes (standardTerrainGuide).
 */
export function heightsFromStandard(name: StandardMapName, graph: CellGraph, seaLevel: number, rng: Rng): Heights {
    const map = STANDARD_MAPS[name]
    const grid = standardGrid(name)
    const read = sampler(map, grid)
    const noise = createNoise2D(rng)
    const n = graph.cellCount
    const land = new Uint8Array(n)
    for (let c = 0; c < n; c++) {
        const [x, y] = graph.points[c]
        land[c] = grid.land[read.at(x, y)]
    }

    // Distance from the coast, in hops, both ways.
    const hops = new Int32Array(n).fill(-1)
    const queue = new Int32Array(n)
    let tail = 0
    for (let c = 0; c < n; c++) {
        if (graph.neighbors[c].some((nb) => land[nb] !== land[c])) (hops[c] = 0), (queue[tail++] = c)
    }
    for (let head = 0; head < tail; head++) {
        const c = queue[head]
        for (const nb of graph.neighbors[c]) if (hops[nb] < 0) (hops[nb] = hops[c] + 1), (queue[tail++] = nb)
    }
    const spacing = Math.sqrt((graph.width * graph.height) / n)

    const heights = new Float32Array(n)
    for (let c = 0; c < n; c++) {
        const [x, y] = graph.points[c]
        const away = Math.max(0, hops[c]) * spacing
        if (!land[c]) {
            heights[c] = Math.max(1, seaLevel - 2 - away * 0.12)
            continue
        }
        const m = read.mountain(x, y)
        const roll = noise(x / 140, y / 140) + 0.5 * noise(x / 60 + 41.3, y / 60 - 12.9)
        const lowland = COAST_RISE * (1 - Math.exp(-(away + spacing) / COAST_REACH))
        // Broad swells in the lowland, so streams wander instead of running straight down to the coast.
        const swell = noise(x / 230 - 71.1, y / 230 + 19.7) + 0.5 * noise(x / 95 + 7.7, y / 95 + 53.1)
        const inland = Math.min(1, away / 60)
        const h = seaLevel + 1 + lowland + MOUNTAIN_RISE * m * (0.8 + 0.2 * roll) + SWELL * swell * inland * (1 - m)
        heights[c] = Math.min(98, Math.max(seaLevel + 0.5, h))
    }
    return heights
}

const RIVER_FALL = 0.006 // how much a traced river's bed rises per map unit upstream
const RIVER_DEPTH = 3 // and how far below the land beside it it lies, at least
const BANK = 0.35 // the ground beside a river keeps this share of its height above the bed
const VALLEY_WIDTH = 30 // map units from a river to the top of its valley's side
const TRACED_LAKE_DEPTH = 2
const MIN_RIVER_POINTS = 24

type FineGrid = { cols: number; rows: number; step: number; elevation: Float32Array; land: Uint8Array }

/**
 * For every land point, the next point on its way to the sea that climbs the
 * least in all (Dijkstra from the sea inward, each step costing its length
 * and more the higher it is). -1 at the sea.
 */
function lowestWayToSea({ cols, rows, elevation, land }: FineGrid, floor: number): Int32Array {
    const n = cols * rows
    const next = new Int32Array(n).fill(-1)
    const cost = new Float64Array(n).fill(Infinity)
    const done = new Uint8Array(n)
    // A binary heap of points by cost.
    const heap: number[] = []
    const push = (i: number) => {
        heap.push(i)
        let k = heap.length - 1
        while (k > 0) {
            const parent = (k - 1) >> 1
            if (cost[heap[parent]] <= cost[heap[k]]) break
            ;[heap[parent], heap[k]] = [heap[k], heap[parent]]
            k = parent
        }
    }
    const pop = () => {
        const top = heap[0]
        const last = heap.pop() as number
        if (heap.length) {
            heap[0] = last
            let k = 0
            for (;;) {
                const l = 2 * k + 1,
                    r = l + 1
                let m = k
                if (l < heap.length && cost[heap[l]] < cost[heap[m]]) m = l
                if (r < heap.length && cost[heap[r]] < cost[heap[m]]) m = r
                if (m === k) break
                ;[heap[m], heap[k]] = [heap[k], heap[m]]
                k = m
            }
        }
        return top
    }
    for (let i = 0; i < n; i++) if (!land[i]) (cost[i] = 0), push(i)
    while (heap.length) {
        const i = pop()
        if (done[i]) continue
        done[i] = 1
        const x = i % cols
        const y = (i - x) / cols
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const nx = x + dx,
                    ny = y + dy
                if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
                const j = ny * cols + nx
                if (done[j] || !land[j]) continue
                const c = cost[i] + (dx && dy ? Math.SQRT2 : 1) * (1 + Math.max(0, elevation[j] - floor))
                if (c < cost[j]) (cost[j] = c), (next[j] = i), push(j)
            }
        }
    }
    return next
}

/**
 * How the drawing shapes the fine grid, for buildTerrain: its rivers are cut
 * in as channels falling steadily to the sea, so the water gathers in them
 * and they become the map's main rivers; and its lakes are the map's lakes,
 * where the noise of the land would otherwise leave ponds in every hollow.
 */
export function standardTerrainGuide(name: StandardMapName) {
    const map = STANDARD_MAPS[name]
    const grid = standardGrid(name)
    const read = sampler(map, grid)
    let lakeMask: Uint8Array | null = null

    const shape = (terrain: FineGrid, floor: number) => {
        const { cols, rows, step, elevation, land } = terrain
        const n = cols * rows
        // 0 dry, 1 river, 2 lake
        const bed = new Uint8Array(n)
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const i = y * cols + x
                if (!land[i]) continue
                const k = read.at((x + 0.5) * step, (y + 0.5) * step)
                if (grid.lake[k]) bed[i] = 2
                else if (grid.river[k]) bed[i] = 1
            }
        }
        lakeMask = bed.map((b) => (b === 2 ? 1 : 0))

        const neighbors = (i: number, visit: (j: number) => void) => {
            const x = i % cols
            const y = (i - x) / cols
            for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const nx = x + dx,
                        ny = y + dy
                    if ((dx || dy) && nx >= 0 && ny >= 0 && nx < cols && ny < rows) visit(ny * cols + nx)
                }
        }

        // How far each land point is from the sea.
        const seaDist = new Int32Array(n).fill(-1)
        const queue = new Int32Array(n)
        let tail = 0
        for (let i = 0; i < n; i++) if (!land[i]) (seaDist[i] = 0), (queue[tail++] = i)
        for (let head = 0; head < tail; head++) {
            const i = queue[head]
            neighbors(i, (j) => {
                if (seaDist[j] < 0) (seaDist[j] = seaDist[i] + 1), (queue[tail++] = j)
            })
        }

        // A river drawn ending inland still reaches the sea, along the lowest
        // ground: the way to the sea that climbs least, from every point.
        const toSea = lowestWayToSea(terrain, floor)
        const piece = new Int32Array(n).fill(-1)
        let pieces = 0
        for (let s = 0; s < n; s++) {
            if (!bed[s] || piece[s] >= 0) continue
            const id = pieces++
            let lowest = s
            tail = 0
            queue[tail++] = s
            piece[s] = id
            for (let head = 0; head < tail; head++) {
                const i = queue[head]
                if (seaDist[i] < seaDist[lowest]) lowest = i
                neighbors(i, (j) => {
                    if (bed[j] && piece[j] < 0) (piece[j] = id), (queue[tail++] = j)
                })
            }
            // A short piece, a river broken by a label, is left for the water to find.
            if (tail < MIN_RIVER_POINTS && bed[s] === 1) {
                for (let k = 0; k < tail; k++) if (bed[queue[k]] === 1) bed[queue[k]] = 0
                continue
            }
            // Down to the sea, or into another river.
            for (let i = toSea[lowest]; i >= 0 && land[i]; i = toSea[i]) {
                if (bed[i] && piece[i] !== id) break
                if (!bed[i]) (bed[i] = 1), (piece[i] = id)
            }
        }

        // Each channel point's distance from the sea, along the channels.
        const along = new Int32Array(n).fill(-1)
        tail = 0
        for (let i = 0; i < n; i++) if (bed[i] && seaDist[i] === 1) (along[i] = 0), (queue[tail++] = i)
        for (let head = 0; head < tail; head++) {
            const i = queue[head]
            neighbors(i, (j) => {
                if (bed[j] && along[j] < 0) (along[j] = along[i] + 1), (queue[tail++] = j)
            })
        }

        const original = elevation.slice()
        const bedHeight = new Float32Array(n)
        for (let i = 0; i < n; i++) {
            if (along[i] < 0) continue
            bedHeight[i] = Math.max(floor, Math.min(original[i] - RIVER_DEPTH, floor + RIVER_FALL * along[i] * step))
            elevation[i] = bedHeight[i]
        }
        // A valley around each channel, its sides climbing back to the land,
        // so the rain on either side runs into the river.
        const source = new Int32Array(n).fill(-1)
        const reach = new Int32Array(n)
        tail = 0
        for (let i = 0; i < n; i++) if (along[i] >= 0) (source[i] = i), (queue[tail++] = i)
        const radius = Math.max(2, Math.round(VALLEY_WIDTH / step))
        for (let head = 0; head < tail; head++) {
            const i = queue[head]
            if (reach[i] >= radius) continue
            neighbors(i, (j) => {
                if (!land[j] || source[j] >= 0) return
                source[j] = source[i]
                reach[j] = reach[i] + 1
                queue[tail++] = j
            })
        }
        for (let i = 0; i < n; i++) {
            if (along[i] >= 0 || source[i] < 0) continue
            const bedNear = bedHeight[source[i]]
            const t = reach[i] / (radius + 1)
            const side = bedNear + (original[i] - bedNear) * (BANK + (1 - BANK) * t * t)
            if (elevation[i] > side) elevation[i] = side
        }
    }

    /** Called with the depth each point sat below its basin's brim: only the drawn lakes stay lakes. */
    const lakes = (lakeDepth: Float32Array) => {
        if (!lakeMask) return
        for (let i = 0; i < lakeDepth.length; i++)
            lakeDepth[i] = lakeMask[i] ? Math.max(lakeDepth[i], TRACED_LAKE_DEPTH) : 0
    }

    return { latitudes: map.latitudes, shape, lakes }
}

// --- Places -----------------------------------------------------------------------

/**
 * The drawing's places, each on the land cell under it (or the nearest land
 * cell, where the coast came out a little different), named as it names them.
 */
export function standardSites(
    name: StandardMapName,
    graph: CellGraph,
    heights: Heights,
    seaLevel: number
): Settlement[] {
    const taken = new Set<number>()
    const sites: Settlement[] = []
    for (const place of STANDARD_MAPS[name].places) {
        let cell = graph.delaunay.find(place.x, place.y)
        if (heights[cell] < seaLevel || taken.has(cell)) {
            // The nearest free land cell, a few rings out at most.
            const seen = new Set([cell])
            let ring = [cell]
            let found = -1
            for (let r = 0; r < 6 && found < 0; r++) {
                const next: number[] = []
                for (const c of ring)
                    for (const nb of graph.neighbors[c]) {
                        if (seen.has(nb)) continue
                        seen.add(nb)
                        next.push(nb)
                        if (found < 0 && heights[nb] >= seaLevel && !taken.has(nb)) found = nb
                    }
                ring = next
            }
            if (found < 0) continue
            cell = found
        }
        taken.add(cell)
        const [x, y] = graph.points[cell]
        sites.push({ cell, x, y, tier: place.tier, name: place.name })
    }
    return sites
}

/** Names for standardSites' sites: the drawing's own. */
export const standardSettlements = (sites: readonly SettlementSite[]): Settlement[] =>
    sites.map((site) => ({ ...site, name: 'name' in site && typeof site.name === 'string' ? site.name : '' }))
