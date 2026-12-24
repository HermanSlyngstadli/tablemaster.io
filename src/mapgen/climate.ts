import { CellGraph } from './graph'
import { Heights } from './heightmap'
import { RiverPath } from './hydrology'

export type Biome =
    | 'glacier'
    | 'tundra'
    | 'taiga'
    | 'steppe'
    | 'grassland'
    | 'temperateForest'
    | 'temperateRainforest'
    | 'hotDesert'
    | 'savanna'
    | 'tropicalForest'
    | 'tropicalRainforest'

export const BIOME_LABELS: Record<Biome, string> = {
    glacier: 'Glacier',
    tundra: 'Tundra',
    taiga: 'Taiga',
    steppe: 'Steppe',
    grassland: 'Grassland',
    temperateForest: 'Temperate Forest',
    temperateRainforest: 'Temperate Rainforest',
    hotDesert: 'Hot Desert',
    savanna: 'Savanna',
    tropicalForest: 'Tropical Forest',
    tropicalRainforest: 'Tropical Rainforest',
}

export interface ClimateModel {
    temperature: Float32Array
    moisture: Float32Array
    biome: Biome[] // meaningful only where the cell is land — water cells are colored by elevation, not biome
}

export interface ClimateOptions {
    equatorTemp: number
    poleTemp: number
    lapseRate: number // temperature lost per elevation unit above sea level
    temperatureBias: number
    moistureBias: number
    /** A region's top and bottom latitudes (see regionLatitude); left out, the map spans pole to pole. */
    latitudes?: [number, number]
}

export const defaultClimateOptions: ClimateOptions = {
    equatorTemp: 27,
    poleTemp: -20,
    lapseRate: 0.15,
    temperatureBias: 0,
    moistureBias: 0,
}

// Same technique as heightmap's smoothHeights: real climate varies smoothly
// across space, so without this, local elevation noise flips individual
// cells across a temperature/moisture threshold and the biome boundary
// reads as a blotchy checkerboard instead of a clean band.
function smoothField(field: Float32Array, graph: CellGraph, passes: number, strength: number) {
    for (let pass = 0; pass < passes; pass++) {
        const next = field.slice()
        for (let i = 0; i < graph.cellCount; i++) {
            const neighbors = graph.neighbors[i]
            if (!neighbors.length) continue
            const sum = neighbors.reduce((total, n) => total + field[n], field[i])
            next[i] = field[i] * (1 - strength) + (sum / (neighbors.length + 1)) * strength
        }
        field.set(next)
    }
}

/**
 * The latitude (0 equator, 1 pole) at a share of the way down a map that
 * covers only a region: its top edge lies `north` from the equator, its
 * bottom `south`, both on the same side unless they straddle it.
 */
export function regionLatitude(down: number, [north, south]: [number, number]) {
    return Math.min(1, Math.abs(north + (south - north) * down))
}

// Warmest at the map's vertical center ("equator"), coldest at the top/bottom
// edges, reduced further by elevation — the same reason real mountains carry
// snow regardless of latitude. Because this already accounts for elevation,
// a tall enough peak reads as glacier/tundra on its own without needing a
// separate hard elevation override.
function computeTemperature(graph: CellGraph, heights: Heights, seaLevel: number, options: ClimateOptions) {
    const temperature = new Float32Array(graph.cellCount)
    const equatorY = graph.height / 2
    const maxDistFromEquator = graph.height / 2

    const range = options.latitudes

    for (let i = 0; i < graph.cellCount; i++) {
        const [, y] = graph.points[i]
        const latitude = range
            ? regionLatitude(y / graph.height, range)
            : Math.min(1, Math.abs(y - equatorY) / maxDistFromEquator)
        const base = options.equatorTemp + (options.poleTemp - options.equatorTemp) * latitude
        const elevationAboveSea = Math.max(0, heights[i] - seaLevel)
        temperature[i] = base - elevationAboveSea * options.lapseRate + options.temperatureBias
    }

    smoothField(temperature, graph, 2, 0.5)
    return temperature
}

// Multi-source BFS distance (in graph hops) from every land cell to the
// nearest water cell, decayed into a 0-100 moisture value — coastal cells
// are wet, deep interiors are dry. Rivers then add a local moisture bonus
// (to the cells they pass through and their immediate neighbors), since a
// river is a water source independent of how far inland it runs.
function computeMoisture(
    graph: CellGraph,
    isLand: (cell: number) => boolean,
    rivers: RiverPath[],
    moistureBias: number
) {
    const moisture = new Float32Array(graph.cellCount)
    const distance = new Int32Array(graph.cellCount).fill(-1)
    const queue: number[] = []

    for (let cell = 0; cell < graph.cellCount; cell++) {
        if (isLand(cell)) continue
        for (const neighbor of graph.neighbors[cell]) {
            if (isLand(neighbor) && distance[neighbor] === -1) {
                distance[neighbor] = 0
                queue.push(neighbor)
            }
        }
    }

    let head = 0
    while (head < queue.length) {
        const cell = queue[head++]
        for (const neighbor of graph.neighbors[cell]) {
            if (!isLand(neighbor) || distance[neighbor] !== -1) continue
            distance[neighbor] = distance[cell] + 1
            queue.push(neighbor)
        }
    }

    for (let cell = 0; cell < graph.cellCount; cell++) {
        if (!isLand(cell)) continue
        const d = distance[cell]
        moisture[cell] = d === -1 ? 20 : Math.max(5, 100 * 0.88 ** d)
    }

    const riverBonusCells = new Set<number>()
    for (const river of rivers) {
        for (const cell of river.cells) {
            riverBonusCells.add(cell)
            for (const neighbor of graph.neighbors[cell]) riverBonusCells.add(neighbor)
        }
    }
    for (const cell of riverBonusCells) {
        if (isLand(cell)) moisture[cell] = Math.min(100, moisture[cell] + 25)
    }

    if (moistureBias !== 0) {
        for (let cell = 0; cell < graph.cellCount; cell++) {
            moisture[cell] = Math.min(100, Math.max(0, moisture[cell] + moistureBias))
        }
    }

    // Water cells never got a moisture value (loop above skips them) — leave
    // them at 100 rather than 0 before smoothing, or averaging would drag
    // coastal land toward 0 instead of the wet value it should be.
    for (let cell = 0; cell < graph.cellCount; cell++) {
        if (!isLand(cell)) moisture[cell] = 100
    }
    smoothField(moisture, graph, 1, 0.4)

    return moisture
}

type TempBand = 'cold' | 'temperate' | 'tropical'
type MoistBand = 'arid' | 'semiArid' | 'humid' | 'wet'

// A Whittaker-style biome matrix: temperature band × moisture band → biome.
const BIOME_MATRIX: Record<TempBand, Record<MoistBand, Biome>> = {
    cold: { arid: 'tundra', semiArid: 'tundra', humid: 'taiga', wet: 'taiga' },
    temperate: {
        arid: 'steppe',
        semiArid: 'grassland',
        humid: 'temperateForest',
        wet: 'temperateRainforest',
    },
    tropical: {
        arid: 'hotDesert',
        semiArid: 'savanna',
        humid: 'tropicalForest',
        wet: 'tropicalRainforest',
    },
}

function classifyBiomes(
    graph: CellGraph,
    heights: Heights,
    seaLevel: number,
    temperature: Float32Array,
    moisture: Float32Array
): Biome[] {
    const biome: Biome[] = new Array(graph.cellCount).fill('grassland')

    for (let i = 0; i < graph.cellCount; i++) {
        if (heights[i] < seaLevel) continue // water cells: biome is unused, elevation coloring handles them

        const temp = temperature[i]
        if (temp < -10) {
            biome[i] = 'glacier'
            continue
        }

        const tempBand: TempBand = temp < 2 ? 'cold' : temp < 18 ? 'temperate' : 'tropical'
        const moist = moisture[i]
        const moistBand: MoistBand = moist < 25 ? 'arid' : moist < 45 ? 'semiArid' : moist < 70 ? 'humid' : 'wet'

        biome[i] = BIOME_MATRIX[tempBand][moistBand]
    }

    return biome
}

export function computeClimate(
    graph: CellGraph,
    heights: Heights,
    seaLevel: number,
    rivers: RiverPath[],
    options: ClimateOptions
): ClimateModel {
    const isLand = (cell: number) => heights[cell] >= seaLevel

    const temperature = computeTemperature(graph, heights, seaLevel, options)
    const moisture = computeMoisture(graph, isLand, rivers, options.moistureBias)
    const biome = classifyBiomes(graph, heights, seaLevel, temperature, moisture)

    return { temperature, moisture, biome }
}

// --- Version 2 --------------------------------------------------------------------

/*
 * Rain carried by the wind. Each latitude has a prevailing wind: trade winds
 * blowing west near the equator, westerlies blowing east in the middle
 * latitudes, polar easterlies blowing west again near the poles. Along each
 * row of the grid, air picks up moisture over the sea and drops it over land:
 * a little everywhere, so interiors far downwind of the sea dry out, and a
 * lot where it climbs, so windward slopes are wet and the land behind a range
 * lies in its rain shadow. Air coming down the far side rains less again.
 *
 * The belts add the large-scale pattern: rising air at the equator and near
 * 60° is wet; sinking air near 30° (where the great deserts sit) and at the
 * poles is dry.
 */

type PrecipitationGrid = { cols: number; rows: number; elevation: Float32Array; land: Uint8Array }

const RAIN_BASE = 0.011 // share of the air's moisture lost per grid step over flat land
const RAIN_CLIMB = 0.05 // more for every unit of height climbed
const RAIN_LEE = 0.45 // descending air rains this much of the usual
const RAIN_RECYCLE = 0.3 // share of the rain that evaporates back into the air
const SEA_RECHARGE = 0.14 // how fast air over the sea takes moisture back up

export function computePrecipitation(
    grid: PrecipitationGrid,
    seaLevel: number,
    latitudes?: [number, number]
): Float32Array {
    const { cols, rows, elevation, land } = grid
    const rain = new Float32Array(cols * rows)

    for (let y = 0; y < rows; y++) {
        const latitude = latitudes
            ? regionLatitude((y + 0.5) / rows, latitudes)
            : Math.min(1, Math.abs(((y + 0.5) / rows) * 2 - 1))
        const wind = latitude < 1 / 3 || latitude >= 2 / 3 ? -1 : 1
        const belt = 0.62 + 0.38 * Math.cos(latitude * 3 * Math.PI)
        const row = y * cols
        let moisture = 1
        // Twice round: the map wraps east to west, so the first lap only sets how wet the air arrives.
        for (let lap = 0; lap < 2; lap++) {
            for (let s = 0; s < cols; s++) {
                const x = wind > 0 ? s : cols - 1 - s
                const i = row + x
                if (!land[i]) {
                    moisture += (1 - moisture) * SEA_RECHARGE
                    continue
                }
                const prev = row + ((x - wind + cols) % cols)
                const climb = elevation[i] - (land[prev] ? elevation[prev] : seaLevel)
                let rate = RAIN_BASE * belt + (climb > 0 ? climb * RAIN_CLIMB : 0)
                if (climb < 0) rate *= RAIN_LEE
                if (rate > 0.6) rate = 0.6
                const fall = moisture * rate
                moisture -= fall * (1 - RAIN_RECYCLE)
                if (lap === 1) rain[i] = fall / RAIN_BASE
            }
        }
    }

    // Winds are never quite as straight as rows: blur a little, over land only.
    blurLand(rain, land, cols, rows, 3, true)
    blurLand(rain, land, cols, rows, 2, false)
    return rain
}

function blurLand(field: Float32Array, land: Uint8Array, cols: number, rows: number, radius: number, vertical: boolean) {
    const src = field.slice()
    const len = vertical ? rows : cols
    const lines = vertical ? cols : rows
    for (let line = 0; line < lines; line++) {
        for (let p = 0; p < len; p++) {
            const i = vertical ? p * cols + line : line * cols + p
            if (!land[i]) continue
            let sum = 0
            let count = 0
            for (let d = -radius; d <= radius; d++) {
                const q = p + d
                if (q < 0 || q >= len) continue
                const j = vertical ? q * cols + line : line * cols + q
                if (!land[j]) continue
                sum += src[j]
                count++
            }
            field[i] = sum / count
        }
    }
}

/** Above the trees: 1 alpine meadow and scrub, 2 bare rock, 3 snow. 0 elsewhere. */
export type AlpineBand = 0 | 1 | 2 | 3

export interface ClimateModelV2 extends ClimateModel {
    band: Uint8Array
    /** 1 for flat, low, wet land by a big river or the coast. */
    marsh: Uint8Array
}

/** The terrain grid fields the climate reads. */
type ClimateGrid = PrecipitationGrid & { cell: Int32Array; precipitation: Float32Array }

const LAPSE_V2 = 0.22
const MOUNTAIN = 22 // land this far above the sea can rise out of its forest

export function computeClimateV2(
    graph: CellGraph,
    heights: Heights,
    seaLevel: number,
    terrain: ClimateGrid,
    rivers: RiverPath[],
    options: ClimateOptions
): ClimateModelV2 {
    const isLand = (cell: number) => heights[cell] >= seaLevel
    const temperature = computeTemperature(graph, heights, seaLevel, { ...options, lapseRate: LAPSE_V2 })

    // Each cell's rain is the mean of its grid points'.
    const sums = new Float64Array(graph.cellCount)
    const counts = new Int32Array(graph.cellCount)
    for (let i = 0; i < terrain.cell.length; i++) {
        if (!terrain.land[i]) continue
        sums[terrain.cell[i]] += terrain.precipitation[i]
        counts[terrain.cell[i]]++
    }
    const moisture = new Float32Array(graph.cellCount)
    for (let c = 0; c < graph.cellCount; c++) {
        if (!isLand(c)) {
            moisture[c] = 100
            continue
        }
        const rain = counts[c] ? sums[c] / counts[c] : 0.5
        moisture[c] = 100 * (1 - Math.exp(-rain * 0.85))
    }

    // Big rivers water the land along them; the small ones don't change the climate.
    const bigRiver = new Uint8Array(graph.cellCount)
    for (const river of rivers) {
        for (let p = 0; p < river.cells.length; p++) if (river.widths[p] >= BIG_RIVER) bigRiver[river.cells[p]] = 1
    }
    for (let c = 0; c < graph.cellCount; c++) {
        if (!isLand(c)) continue
        if (bigRiver[c]) moisture[c] += 12
        moisture[c] = Math.min(100, Math.max(0, moisture[c] + options.moistureBias))
    }
    smoothField(moisture, graph, 1, 0.4)

    const biome = classifyBiomesV2(heights, seaLevel, temperature, moisture)
    const band = new Uint8Array(graph.cellCount)
    for (let c = 0; c < graph.cellCount; c++) {
        if (!isLand(c) || heights[c] - seaLevel < MOUNTAIN) continue
        // The bands climb with warmth: a peak in the tropics keeps its meadow far higher than one in the north.
        const t = temperature[c]
        if (t < -9) {
            band[c] = 3
            biome[c] = 'glacier'
        } else if (t < -4) {
            band[c] = 2
            biome[c] = 'tundra'
        } else if (t < 1) {
            band[c] = 1
            biome[c] = 'tundra'
        }
    }

    const marsh = new Uint8Array(graph.cellCount)
    for (let c = 0; c < graph.cellCount; c++) {
        if (!isLand(c) || band[c] || heights[c] - seaLevel > 4 || moisture[c] < 48 || temperature[c] < -4) continue
        let coast = false
        let steep = false
        let river = bigRiver[c] === 1
        for (const n of graph.neighbors[c]) {
            if (!isLand(n)) coast = true
            else if (Math.abs(heights[n] - heights[c]) > 2.2) steep = true
            if (bigRiver[n]) river = true
        }
        if (!steep && (coast || river)) marsh[c] = 1
    }

    return { temperature, moisture, biome, band, marsh }
}

/** Rivers this wide (flow over the river threshold) count as big: they water the land and make marshes. */
export const BIG_RIVER = 18

function classifyBiomesV2(heights: Heights, seaLevel: number, temperature: Float32Array, moisture: Float32Array) {
    const biome: Biome[] = new Array(heights.length).fill('grassland')
    for (let i = 0; i < heights.length; i++) {
        if (heights[i] < seaLevel) continue
        const temp = temperature[i]
        if (temp < -10) {
            biome[i] = 'glacier'
            continue
        }
        const tempBand: TempBand = temp < 1 ? 'cold' : temp < 17 ? 'temperate' : 'tropical'
        const moist = moisture[i]
        const moistBand: MoistBand = moist < 24 ? 'arid' : moist < 42 ? 'semiArid' : moist < 66 ? 'humid' : 'wet'
        biome[i] = BIOME_MATRIX[tempBand][moistBand]
    }
    return biome
}
