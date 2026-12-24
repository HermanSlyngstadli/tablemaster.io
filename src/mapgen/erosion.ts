import { createNoise2D } from 'simplex-noise'
import { CellGraph } from './graph'
import { Heights } from './heightmap'
import { createRng } from './rng'
import { computePrecipitation } from './climate'

/*
 * Version 2 land: water shapes it.
 *
 * The cells are too coarse to carve a valley into, so the land is worked on
 * a fine grid instead, about eight points to a cell:
 *
 * 1. The cell heights are spread onto the grid through the Delaunay
 *    triangles. A grid point is land exactly when the cell it falls in is,
 *    so the coast stays where the cells put it.
 * 2. Ridged noise is added, strong in the mountains and nothing at the
 *    coast, so ranges get crests instead of being round blobs.
 * 3. A few passes of stream-power erosion: route the water downhill (after
 *    filling every pit, so it always reaches the sea), add up how much
 *    passes each point, and lower each point in proportion to √flow · slope
 *    (see erode). Where water gathers it cuts deeper, which is what branches
 *    the valleys.
 * 4. Rain is worked out on the carved land (see computePrecipitation), and
 *    the water routed once more, weighted by it. Rivers, lakes and climate
 *    all read this grid; the cells get their heights back from it, so the
 *    stages that work on cells (settlements, kingdoms) carry on as before.
 *
 * Everything here is a typed array and a fixed loop order, so the same seed
 * always carves the same land. Its random values come from streams seeded
 * apart from the land's own, drawn in a fixed order.
 */

export interface TerrainGrid {
    cols: number
    rows: number
    /** Map units between grid points. Point (x, y) sits at ((x + 0.5) · step, (y + 0.5) · step). */
    step: number
    /** Height on the 0–100 scale of the cells, after erosion. Land never drops below sea level. */
    elevation: Float32Array
    /** 1 where the point is land. */
    land: Uint8Array
    /** The Voronoi cell each point belongs to. */
    cell: Int32Array
    /** Where water leaves each land point: a land or sea point, or -1 off the map's edge. */
    receiver: Int32Array
    /** Land points, every point after the one it drains into. */
    order: Int32Array
    /** Rain gathered from upstream, in grid points of average rain (precipitation-weighted area). */
    flow: Float32Array
    /** How far a point sat below the level its pit filled to, before erosion: lakes. */
    lakeDepth: Float32Array
    /** Rain falling on each land point; 1 is a wet, flat coast. */
    precipitation: Float32Array
}

/** Grid points per Voronoi cell. */
const POINTS_PER_CELL = 8
/** The lowest land may go: a little above the sea, so coasts stay land. */
const SHORE = 0.5

const RIDGE_AMPLITUDE = 26
const RIDGE_WAVELENGTH = 130 // map units between ridge crests, roughly
const DETAIL_AMPLITUDE = 5
const EROSION_PASSES = 14
const EROSION_K = 0.06
const DIFFUSION = 0.18
const BASE_RUNOFF = 0.25

// Seeds for the streams this stage draws from, apart from the land's own.
const RIDGE_SEED = 7368787

export function gridIndexAt(grid: Pick<TerrainGrid, 'cols' | 'rows' | 'step'>, x: number, y: number) {
    const gx = Math.min(grid.cols - 1, Math.max(0, Math.floor(x / grid.step)))
    const gy = Math.min(grid.rows - 1, Math.max(0, Math.floor(y / grid.step)))
    return gy * grid.cols + gx
}

/** For a map drawn by hand: where it lies on the globe, and how its drawing shapes the land. */
export interface TerrainGuide {
    latitudes?: [number, number]
    /** Reshapes the fine grid once it has its ridges, before the water carves it. */
    shape?: (grid: GridLand, floor: number) => void
    /** Decides where the lakes are, given how deep each point sat in a basin before erosion. */
    lakes?: (lakeDepth: Float32Array) => void
}

export function buildTerrain(
    graph: CellGraph,
    heights: Heights,
    seaLevel: number,
    seed: number,
    guide: TerrainGuide = {}
): { terrain: TerrainGrid; heights: Heights } {
    const step = Math.sqrt((graph.width * graph.height) / graph.cellCount / POINTS_PER_CELL)
    const cols = Math.ceil(graph.width / step)
    const rows = Math.ceil(graph.height / step)
    const n = cols * rows

    const { elevation, cell } = rasterize(graph, heights, cols, rows, step)
    const land = new Uint8Array(n)
    const floor = seaLevel + SHORE
    for (let i = 0; i < n; i++) {
        if (heights[cell[i]] >= seaLevel) {
            land[i] = 1
            if (elevation[i] < floor) elevation[i] = floor
        } else if (elevation[i] >= seaLevel) elevation[i] = seaLevel - 0.01
    }

    riseFromShore(elevation, land, cols, rows, floor)
    addRidges(elevation, land, cols, rows, step, seaLevel, seed)

    const grid = { cols, rows, step, elevation, land }
    guide.shape?.(grid, floor)
    const receiver = new Int32Array(n)
    const filled = new Float32Array(n)
    let landCount = 0
    for (let i = 0; i < n; i++) landCount += land[i]
    const order = new Int32Array(landCount)
    const flow = new Float32Array(n)
    const scratch = new Float32Array(n)

    // Lakes are the basins the land had before the water cut its way out of
    // them: left to run, erosion breaches every one.
    const lakeDepth = new Float32Array(n)
    for (let pass = 0; pass < EROSION_PASSES; pass++) {
        flood(grid, receiver, order, filled)
        if (pass === 0) {
            for (let i = 0; i < n; i++) if (land[i]) lakeDepth[i] = filled[i] - elevation[i]
            guide.lakes?.(lakeDepth)
        }
        accumulate(order, receiver, land, flow, null)
        erode(grid, receiver, order, flow, seaLevel)
        diffuse(grid, scratch, floor)
    }

    flood(grid, receiver, order, filled)

    // Rivers gather rain, plus a little everywhere so a river can still cross dry land.
    const precipitation = computePrecipitation({ cols, rows, elevation, land }, seaLevel, guide.latitudes)
    const runoff = new Float32Array(n)
    for (let i = 0; i < n; i++) runoff[i] = BASE_RUNOFF + precipitation[i]
    accumulate(order, receiver, land, flow, runoff)

    // The cells take their heights back from the grid: the mean of their land points.
    const sums = new Float64Array(graph.cellCount)
    const counts = new Int32Array(graph.cellCount)
    for (let i = 0; i < n; i++) {
        if (!land[i]) continue
        sums[cell[i]] += elevation[i]
        counts[cell[i]]++
    }
    const resampled = heights.slice()
    for (let c = 0; c < graph.cellCount; c++) if (counts[c] > 0) resampled[c] = sums[c] / counts[c]

    return {
        terrain: { cols, rows, step, elevation, land, cell, receiver, order, flow, lakeDepth, precipitation },
        heights: resampled,
    }
}

/**
 * Spreads the cell heights over the grid, linearly across each Delaunay
 * triangle, and gives each point the nearest of its triangle's three cells.
 * Points outside every triangle (a thin strip at the map's edge) take their
 * nearest cell's height.
 */
function rasterize(graph: CellGraph, heights: Heights, cols: number, rows: number, step: number) {
    const n = cols * rows
    const elevation = new Float32Array(n)
    const cell = new Int32Array(n).fill(-1)
    const { triangles } = graph.delaunay
    const pts = graph.points

    for (let t = 0; t < triangles.length; t += 3) {
        const a = triangles[t]
        const b = triangles[t + 1]
        const c = triangles[t + 2]
        const [ax, ay] = pts[a]
        const [bx, by] = pts[b]
        const [cx, cy] = pts[c]
        const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if (Math.abs(det) < 1e-12) continue
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) / step - 0.5))
        const x1 = Math.min(cols - 1, Math.floor(Math.max(ax, bx, cx) / step - 0.5))
        const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) / step - 0.5))
        const y1 = Math.min(rows - 1, Math.floor(Math.max(ay, by, cy) / step - 0.5))
        for (let gy = y0; gy <= y1; gy++) {
            const py = (gy + 0.5) * step
            for (let gx = x0; gx <= x1; gx++) {
                const i = gy * cols + gx
                if (cell[i] !== -1) continue
                const px = (gx + 0.5) * step
                const l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / det
                const l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / det
                const l3 = 1 - l1 - l2
                if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue
                elevation[i] = l1 * heights[a] + l2 * heights[b] + l3 * heights[c]
                const da = (px - ax) ** 2 + (py - ay) ** 2
                const db = (px - bx) ** 2 + (py - by) ** 2
                const dc = (px - cx) ** 2 + (py - cy) ** 2
                cell[i] = da <= db && da <= dc ? a : db <= dc ? b : c
            }
        }
    }

    let hint = 0
    for (let i = 0; i < n; i++) {
        if (cell[i] !== -1) continue
        const px = ((i % cols) + 0.5) * step
        const py = (Math.floor(i / cols) + 0.5) * step
        hint = graph.delaunay.find(px, py, hint)
        cell[i] = hint
        elevation[i] = heights[hint]
    }
    return { elevation, cell }
}

/**
 * Ridged multi-octave noise on land, scaled by how high the land already is:
 * mountains get crests and spurs, lowland only a little roughness for the
 * water to find its way through.
 */
function addRidges(
    elevation: Float32Array,
    land: Uint8Array,
    cols: number,
    rows: number,
    step: number,
    seaLevel: number,
    seed: number
) {
    const noise = createNoise2D(createRng(seed + RIDGE_SEED))
    const floor = seaLevel + SHORE
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const i = y * cols + x
            if (!land[i]) continue
            const px = (x + 0.5) * step
            const py = (y + 0.5) * step
            let ridged = 0
            let amp = 0.5
            let weight = 1
            let freq = 1 / RIDGE_WAVELENGTH
            for (let o = 0; o < 3; o++) {
                let r = 1 - Math.abs(noise(px * freq + o * 31.7, py * freq - o * 17.3))
                r *= r
                r *= weight
                weight = Math.min(1, r * 2)
                ridged += r * amp
                amp *= 0.5
                freq *= 2.1
            }
            // Rolling ground at a middle scale, everywhere but the shore: it bends the water's way
            // downhill so streams wander into each other instead of running side by side.
            const roll = noise(px / 55 + 101.1, py / 55 - 57.9) + 0.5 * noise(px / 24 - 33.3, py / 24 + 71.7)
            const t = Math.min(1, Math.max(0, (elevation[i] - seaLevel) / 40))
            const h =
                elevation[i] +
                RIDGE_AMPLITUDE * t * t * (ridged - 0.3) +
                DETAIL_AMPLITUDE * Math.min(1, (elevation[i] - seaLevel) / 6) * (0.4 + t) * roll
            elevation[i] = Math.min(100, Math.max(floor, h))
        }
    }
}

/**
 * Where the triangles dip below the sea on land (between a land cell and a
 * sea cell), the land was raised to the shore level: a flat shelf, over which
 * water runs in straight parallel lines. Instead it rises gently with the
 * distance from the sea.
 */
function riseFromShore(elevation: Float32Array, land: Uint8Array, cols: number, rows: number, floor: number) {
    const n = cols * rows
    const dist = new Int32Array(n).fill(-1)
    const queue = new Int32Array(n)
    let tail = 0
    for (let i = 0; i < n; i++) if (!land[i]) (dist[i] = 0), (queue[tail++] = i)
    let head = 0
    while (head < tail) {
        const i = queue[head++]
        const x = i % cols
        const y = (i - x) / cols
        const next = dist[i] + 1
        if (x > 0 && dist[i - 1] < 0) (dist[i - 1] = next), (queue[tail++] = i - 1)
        if (x < cols - 1 && dist[i + 1] < 0) (dist[i + 1] = next), (queue[tail++] = i + 1)
        if (y > 0 && dist[i - cols] < 0) (dist[i - cols] = next), (queue[tail++] = i - cols)
        if (y < rows - 1 && dist[i + cols] < 0) (dist[i + cols] = next), (queue[tail++] = i + cols)
    }
    for (let i = 0; i < n; i++) {
        if (!land[i] || dist[i] < 0) continue
        const shore = floor + 0.35 * (dist[i] - 1)
        if (elevation[i] < shore) elevation[i] = shore
    }
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1]
const DY = [0, 0, 1, -1, 1, -1, 1, -1]

export type GridLand = { cols: number; rows: number; step: number; elevation: Float32Array; land: Uint8Array }

/**
 * Priority-flood (Barnes et al. 2014): grows inward from the coast and the
 * map's edge, always from the lowest point reached so far. Each land point
 * drains into the neighbour that reached it, which is its lowest neighbour,
 * or the way out of the pit it sits in. `order` lists land points with every
 * point after the one it drains into; `filled` is the level water fills to.
 */
function flood(grid: GridLand, receiver: Int32Array, order: Int32Array, filled: Float32Array) {
    const { cols, rows, elevation, land } = grid
    const n = cols * rows
    const visited = new Uint8Array(n)
    const heap = new MinHeap(n)
    const pit = new Int32Array(n)
    let pitHead = 0
    let pitTail = 0

    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const i = y * cols + x
            if (!land[i]) continue
            let outlet = -2
            if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) outlet = -1
            else {
                let lowest = Infinity
                for (let k = 0; k < 8; k++) {
                    const j = i + DY[k] * cols + DX[k]
                    if (!land[j] && elevation[j] < lowest) {
                        lowest = elevation[j]
                        outlet = j
                    }
                }
            }
            if (outlet === -2) continue
            receiver[i] = outlet
            visited[i] = 1
            filled[i] = elevation[i]
            heap.push(i, elevation[i])
        }
    }

    let count = 0
    for (;;) {
        let cur: number
        if (pitHead < pitTail) cur = pit[pitHead++]
        else if (heap.size > 0) cur = heap.pop()
        else break
        order[count++] = cur
        const x = cur % cols
        const y = (cur - x) / cols
        const level = filled[cur]
        for (let k = 0; k < 8; k++) {
            const nx = x + DX[k]
            const ny = y + DY[k]
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
            const j = ny * cols + nx
            if (!land[j] || visited[j]) continue
            visited[j] = 1
            receiver[j] = cur
            if (elevation[j] <= level) {
                filled[j] = level
                pit[pitTail++] = j
            } else {
                filled[j] = elevation[j]
                heap.push(j, elevation[j])
            }
        }
    }

    // Outside the pits, water takes the steepest way down, not just the lowest
    // neighbour: a diagonal neighbour is farther, so it is lower more often, and
    // picking it would cut dead-straight 45° channels. Only points strictly
    // lower on the filled surface qualify, and those come earlier in `order`.
    for (let k = 0; k < count; k++) {
        const i = order[k]
        const x = i % cols
        const y = (i - x) / cols
        if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) continue
        const level = filled[i]
        let best = -1
        let bestSlope = 0
        for (let d = 0; d < 8; d++) {
            const j = i + DY[d] * cols + DX[d]
            const below = land[j] ? filled[j] : elevation[j]
            if (below >= level) continue
            const slope = (level - below) * (d < 4 ? 1 : Math.SQRT1_2)
            if (slope > bestSlope) {
                bestSlope = slope
                best = j
            }
        }
        if (best !== -1) receiver[i] = best
    }
    return count
}

/** Adds up the water reaching each point: its own rain plus everything upstream. */
function accumulate(
    order: Int32Array,
    receiver: Int32Array,
    land: Uint8Array,
    flow: Float32Array,
    rain: Float32Array | null
) {
    flow.fill(0)
    for (let k = 0; k < order.length; k++) {
        const i = order[k]
        flow[i] = rain ? rain[i] : 1
    }
    for (let k = order.length - 1; k >= 0; k--) {
        const i = order[k]
        const r = receiver[i]
        if (r >= 0 && land[r]) flow[r] += flow[i]
    }
}

/**
 * Stream-power erosion: each point is cut towards the point it drains into
 * by k · √flow · drop, never below it. Points are taken downstream first, so
 * a valley deepens all the way up from its mouth in one pass. Ridges, which
 * gather almost no water, barely move: that contrast is what branches the
 * valleys. (The square root, rather than a logarithm, lets big rivers cut
 * clearly deeper than brooks.)
 */
function erode(grid: GridLand, receiver: Int32Array, order: Int32Array, flow: Float32Array, seaLevel: number) {
    const { elevation, land } = grid
    const base = seaLevel + SHORE
    for (let k = 0; k < order.length; k++) {
        const i = order[k]
        const r = receiver[i]
        if (r < 0) continue
        const below = land[r] ? elevation[r] : base
        const drop = elevation[i] - below
        if (drop <= 0) continue
        elevation[i] -= drop * Math.min(0.85, EROSION_K * Math.sqrt(flow[i]))
    }
}

/** A little hillslope creep between passes, so the cuts read as valleys, not slots. */
function diffuse(grid: GridLand, scratch: Float32Array, floor: number) {
    const { cols, rows, elevation, land } = grid
    scratch.set(elevation)
    for (let y = 1; y < rows - 1; y++) {
        for (let x = 1; x < cols - 1; x++) {
            const i = y * cols + x
            if (!land[i]) continue
            let sum = 0
            let count = 0
            if (land[i - 1]) (sum += scratch[i - 1]), count++
            if (land[i + 1]) (sum += scratch[i + 1]), count++
            if (land[i - cols]) (sum += scratch[i - cols]), count++
            if (land[i + cols]) (sum += scratch[i + cols]), count++
            if (!count) continue
            const h = scratch[i] + DIFFUSION * (sum / count - scratch[i])
            elevation[i] = h < floor ? floor : h
        }
    }
}

/** A binary min-heap of grid points keyed by height. Ties pop in a fixed order. */
class MinHeap {
    size = 0
    private idx: Int32Array
    private key: Float32Array
    constructor(capacity: number) {
        this.idx = new Int32Array(capacity)
        this.key = new Float32Array(capacity)
    }
    push(i: number, k: number) {
        let n = this.size++
        while (n > 0) {
            const p = (n - 1) >> 1
            if (this.key[p] <= k) break
            this.idx[n] = this.idx[p]
            this.key[n] = this.key[p]
            n = p
        }
        this.idx[n] = i
        this.key[n] = k
    }
    pop(): number {
        const top = this.idx[0]
        const last = --this.size
        if (last > 0) {
            const i = this.idx[last]
            const k = this.key[last]
            let n = 0
            for (;;) {
                let c = 2 * n + 1
                if (c >= last) break
                if (c + 1 < last && this.key[c + 1] < this.key[c]) c++
                if (this.key[c] >= k) break
                this.idx[n] = this.idx[c]
                this.key[n] = this.key[c]
                n = c
            }
            this.idx[n] = i
            this.key[n] = k
        }
        return top
    }
}
