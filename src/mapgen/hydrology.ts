import { CellGraph } from './graph'
import { Heights } from './heightmap'
import { Point } from './points'
import { createNoise2D } from 'simplex-noise'
import { createRng } from './rng'
import { gridIndexAt, TerrainGrid } from './erosion'

// A river path through consecutive cell centers, with per-point accumulated
// flux (same units as computeWaterFlow below) so rendering can taper the
// stroke width — thin near the source, wide near the mouth. `cells`
// parallels `points` so other stages (climate's moisture-from-rivers) can
// key off cell index without re-deriving it from coordinates.
export interface RiverPath {
    points: Point[]
    widths: number[]
    cells: number[]
    /** Version 2: the river this one flows into, by index; left out for a river reaching the sea. */
    joins?: number
    /** Version 2: a channel a delta splits off a big river. */
    distributary?: boolean
}

// A landlocked body of water: one or more adjacent "sink" cells (nowhere
// lower to drain to) at a similar height, merged into one basin.
export interface Lake {
    cells: number[]
    center: Point
}

export interface FlowResult {
    flowTo: Int32Array // index of the neighbor each cell drains into, -1 if none (a local depression)
    flux: Float32Array // accumulated discharge per cell
}

// Steepest-descent flow: every land cell drains into whichever neighbor is
// lowest (which may be a water cell, ending the flow there). Flux starts
// proportional to a cell's own elevation (a stand-in for rainfall until a
// real climate stage exists) and is accumulated by visiting cells from
// highest to lowest, so by the time a cell hands its water downhill, every
// upstream contribution has already been folded into it.
//
// Exported (rather than kept private) so rivers and lakes can share one
// computation instead of each recomputing it.
export function computeWaterFlow(graph: CellGraph, heights: Heights, isLand: (cell: number) => boolean): FlowResult {
    const flowTo = new Int32Array(graph.cellCount).fill(-1)
    const flux = new Float32Array(graph.cellCount)
    const landCells: number[] = []

    for (let cell = 0; cell < graph.cellCount; cell++) {
        if (!isLand(cell)) continue
        landCells.push(cell)
        flux[cell] = heights[cell]

        let lowest = -1
        let lowestHeight = heights[cell]
        for (const neighbor of graph.neighbors[cell]) {
            if (heights[neighbor] < lowestHeight) {
                lowestHeight = heights[neighbor]
                lowest = neighbor
            }
        }
        flowTo[cell] = lowest
    }

    landCells.sort((a, b) => heights[b] - heights[a])
    for (const cell of landCells) {
        const target = flowTo[cell]
        if (target !== -1) flux[target] += flux[cell]
    }

    return { flowTo, flux }
}

// A percentile flux threshold, shared by rivers and lakes: the same
// "how significant does the flow need to be" bar decides both what counts
// as a river and what counts as a lake-worthy sink, so one density dial
// governs both instead of needing a second one just for lakes.
function fluxThreshold(graph: CellGraph, isLand: (cell: number) => boolean, flux: Float32Array, densityPercent: number) {
    const landFlux: number[] = []
    for (let cell = 0; cell < graph.cellCount; cell++) {
        if (isLand(cell)) landFlux.push(flux[cell])
    }
    if (landFlux.length === 0) return null

    landFlux.sort((a, b) => b - a)
    const rank = Math.max(0, Math.min(landFlux.length - 1, Math.floor((landFlux.length * densityPercent) / 100)))
    return landFlux[rank]
}

// densityPercent (0-100): what fraction of land cells, ranked by accumulated
// flux, count as rivers. A percentile threshold (rather than a fixed flux
// value) keeps the dial behaving consistently across map sizes and
// templates instead of needing retuning per map.
export function extractRivers(
    graph: CellGraph,
    heights: Heights,
    isLand: (cell: number) => boolean,
    flow: FlowResult,
    densityPercent: number
): RiverPath[] {
    const { flowTo, flux } = flow
    const threshold = fluxThreshold(graph, isLand, flux, densityPercent)
    if (threshold === null) return []

    const isRiverCell = (cell: number) => isLand(cell) && flux[cell] > 0 && flux[cell] >= threshold

    // A source is a river cell with no upstream river cell feeding it —
    // walking downhill from every source traces the whole network exactly
    // once, since a tributary stops as soon as it joins an already-claimed
    // (already drawn) downstream stretch instead of redrawing it.
    const hasRiverUpstream = new Uint8Array(graph.cellCount)
    for (let cell = 0; cell < graph.cellCount; cell++) {
        if (!isRiverCell(cell)) continue
        const target = flowTo[cell]
        if (target !== -1 && isRiverCell(target)) hasRiverUpstream[target] = 1
    }

    const claimed = new Set<number>()
    const rivers: RiverPath[] = []

    for (let cell = 0; cell < graph.cellCount; cell++) {
        if (!isRiverCell(cell) || hasRiverUpstream[cell]) continue

        const points: Point[] = [graph.points[cell]]
        const widths: number[] = [flux[cell]]
        const cells: number[] = [cell]
        claimed.add(cell)

        let current = cell
        for (;;) {
            const next = flowTo[current]
            if (next === -1) break // dead end: a local depression with no lower neighbor — see identifyLakes

            points.push(graph.points[next])
            widths.push(flux[next])
            cells.push(next)

            if (!isRiverCell(next) || claimed.has(next)) break // reached the sea, or joined an existing stem
            claimed.add(next)
            current = next
        }

        if (points.length >= 2) rivers.push({ points, widths, cells })
    }

    return rivers
}

// Where flow simply had nowhere left to go — a real topographic depression
// with no lower neighbor at all — water pools instead of vanishing. This is
// exactly the dead end extractRivers stops at above; a lake is what that
// dead end actually is. Adjacent sink cells at a similar height merge into
// one basin instead of each rendering as its own isolated puddle.
export function identifyLakes(
    graph: CellGraph,
    heights: Heights,
    isLand: (cell: number) => boolean,
    flow: FlowResult,
    densityPercent: number
): Lake[] {
    const { flowTo, flux } = flow
    const threshold = fluxThreshold(graph, isLand, flux, densityPercent)
    if (threshold === null) return []

    const isSink = (cell: number) => isLand(cell) && flowTo[cell] === -1 && flux[cell] >= threshold

    const visited = new Uint8Array(graph.cellCount)
    const lakes: Lake[] = []

    for (let start = 0; start < graph.cellCount; start++) {
        if (visited[start] || !isSink(start)) continue

        const group: number[] = []
        const queue = [start]
        visited[start] = 1

        while (queue.length) {
            const cell = queue.shift() as number
            group.push(cell)
            for (const neighbor of graph.neighbors[cell]) {
                if (visited[neighbor] || !isSink(neighbor)) continue
                if (Math.abs(heights[neighbor] - heights[cell]) > 3) continue // only near-flat basins merge
                visited[neighbor] = 1
                queue.push(neighbor)
            }
        }

        let x = 0
        let y = 0
        for (const cell of group) {
            x += graph.points[cell][0]
            y += graph.points[cell][1]
        }
        lakes.push({ cells: group, center: [x / group.length, y / group.length] })
    }

    return lakes
}

// --- Version 2: rivers on the terrain grid --------------------------------------------

/*
 * Rivers come from the carved grid's flow (see erosion.ts). Every grid point
 * whose gathered rain passes the threshold is river, which is a much lower
 * bar than a cell needed, so the small streams feeding the big rivers show.
 * The network is a tree: each river is traced up from where it ends,
 * following its largest branch; every other branch becomes a tributary that
 * ends where it joins. Widths are flow over the threshold, so 1 is the
 * smallest stream drawn.
 */

/** The share of land grid points the riverDensity dial counts, per percent. */
const GRID_RIVER_SHARE = 1.4
const MEANDER = 0.45 // most a river swings aside, in grid steps
const DELTA_FLOW = 55 // rivers this big (flow over the threshold) can end in a delta
const DELTA_FLAT = 6 // ... if the land where they split is no higher than this above the sea
const LAKE_DEPTH = 0.6
const MIN_COAST_RIVER = 7 // grid points a river with no tributaries needs to be drawn

// Seeds for the streams this stage draws from.
const MEANDER_SEED = 2750159
const DELTA_SEED = 5915587

/** How much flow a grid point needs to be drawn as river. */
export function gridRiverThreshold(terrain: TerrainGrid, densityPercent: number): number {
    const { land, flow } = terrain
    let count = 0
    for (let i = 0; i < land.length; i++) count += land[i]
    if (count === 0) return Infinity
    const values = new Float32Array(count)
    let k = 0
    for (let i = 0; i < land.length; i++) if (land[i]) values[k++] = flow[i]
    values.sort()
    const share = Math.floor((count * densityPercent * GRID_RIVER_SHARE) / 100)
    return values[Math.max(0, Math.min(count - 1, count - 1 - share))]
}

export function extractRiverNetwork(
    terrain: TerrainGrid,
    seaLevel: number,
    densityPercent: number,
    seed: number
): RiverPath[] {
    const { cols, land, flow, receiver, step, elevation } = terrain
    const n = land.length
    const threshold = gridRiverThreshold(terrain, densityPercent)
    const isRiver = (i: number) => land[i] === 1 && flow[i] >= threshold

    // The river points draining into each river point, as one packed list.
    const start = new Int32Array(n + 1)
    for (let i = 0; i < n; i++) {
        if (!isRiver(i)) continue
        const r = receiver[i]
        if (r >= 0 && land[r]) start[r + 1]++
    }
    for (let i = 0; i < n; i++) start[i + 1] += start[i]
    const fill = start.slice(0, n)
    const upstream = new Int32Array(start[n])
    for (let i = 0; i < n; i++) {
        if (!isRiver(i)) continue
        const r = receiver[i]
        if (r >= 0 && land[r]) upstream[fill[r]++] = i
    }

    const meander = createNoise2D(createRng(seed + MEANDER_SEED))
    const deltaRng = createRng(seed + DELTA_SEED)
    const at = (i: number): Point => [((i % cols) + 0.5) * step, (Math.floor(i / cols) + 0.5) * step]
    const isLandAt = (x: number, y: number) =>
        x >= 0 && y >= 0 && x < cols * step && y < terrain.rows * step && land[gridIndexAt(terrain, x, y)] === 1

    const rivers: RiverPath[] = []

    const finish = (path: number[], end: number, joins: number | undefined) => {
        // path runs from the source down to `end`'s upstream neighbour; `end` is where it stops.
        const grid = end >= 0 ? [...path, end] : path
        const points = grid.map(at)
        const widths = grid.map((i) => Math.max(1, flow[i] / threshold))
        if (!land[grid[grid.length - 1]]) widths[widths.length - 1] = widths[widths.length - 2]
        const index = rivers.length

        // Swing aside where the land is flat, never at the ends, so joins and mouths stay put.
        let along = 0
        const last = points.length - 1
        for (let k = 1; k < last; k++) {
            const [ax, ay] = points[k - 1]
            const [bx, by] = points[k + 1]
            along += Math.hypot(points[k][0] - ax, points[k][1] - ay)
            const tx = bx - ax
            const ty = by - ay
            const len = Math.hypot(tx, ty) || 1
            const slope = Math.max(0, elevation[grid[k - 1]] - elevation[grid[k + 1]]) / len
            const flat = Math.max(0, 1 - slope / 0.04)
            const taper = Math.min(1, k / 3, (last - k) / 3)
            const swing = MEANDER * step * flat * taper * meander(along / (6 * step), index * 3.1)
            points[k] = [points[k][0] - (ty / len) * swing, points[k][1] + (tx / len) * swing]
        }

        const river = smoothRiver(points, widths)
        rivers.push({
            ...river,
            cells: river.points.map(([x, y]) => terrain.cell[gridIndexAt(terrain, x, y)]),
            ...(joins === undefined ? {} : { joins }),
        })

        // A big river reaching the sea over flat land splits into a delta.
        if (joins !== undefined || end < 0 || land[end] || grid.length < 8) return
        const mouthFlow = widths[widths.length - 2]
        const back = Math.min(9, Math.floor(grid.length / 3))
        const split = grid.length - 1 - back
        if (mouthFlow < DELTA_FLOW || elevation[grid[split]] - seaLevel > DELTA_FLAT) return
        const channels = 1 + Math.floor(deltaRng() * 3) // 1 to 3 more, so 2 to 4 in all
        const bends = Array.from({ length: channels }, () => deltaRng() - 0.5)
        const [sx, sy] = points[split]
        const [mx, my] = points[points.length - 1]
        const dl = Math.hypot(mx - sx, my - sy) || 1
        const dx = (mx - sx) / dl
        const dy = (my - sy) / dl
        const spread = Math.max(2 * step, dl * 0.45)
        for (let c = 0; c < channels; c++) {
            const side = c % 2 === 0 ? 1 : -1
            const offset = side * spread * (1 + Math.floor(c / 2) * 0.8)
            let tx = mx - dy * offset
            let ty = my + dx * offset
            let tries = 0
            while (isLandAt(tx, ty) && tries++ < 8) {
                tx += dx * step
                ty += dy * step
            }
            if (isLandAt(tx, ty)) continue
            const cx = (sx + tx) / 2 - dy * offset * 0.15 + bends[c] * step * 2
            const cy = (sy + ty) / 2 + dx * offset * 0.15 + bends[c] * step * 2
            const pts: Point[] = []
            for (let s = 0; s <= 8; s++) {
                const t = s / 8
                const u = 1 - t
                pts.push([u * u * sx + 2 * u * t * cx + t * t * tx, u * u * sy + 2 * u * t * cy + t * t * ty])
            }
            const w = Math.max(1, mouthFlow * 0.3)
            rivers.push({
                points: pts,
                widths: pts.map(() => w),
                cells: pts.map(([x, y]) => terrain.cell[gridIndexAt(terrain, x, y)]),
                joins: index,
                distributary: true,
            })
        }
    }

    const stack: { from: number; joins: number | undefined; end: number }[] = []
    for (let mouth = 0; mouth < n; mouth++) {
        if (!isRiver(mouth)) continue
        const r = receiver[mouth]
        if (r >= 0 && land[r]) continue
        stack.push({ from: mouth, joins: undefined, end: r })
        while (stack.length) {
            const { from, joins, end } = stack.pop() as (typeof stack)[number]
            const path = [from]
            const branches: number[] = []
            let cur = from
            for (;;) {
                let main = -1
                for (let k = start[cur]; k < start[cur + 1]; k++) {
                    const u = upstream[k]
                    if (main === -1 || flow[u] > flow[main]) main = u
                }
                if (main === -1) break
                for (let k = start[cur]; k < start[cur + 1]; k++) if (upstream[k] !== main) branches.push(upstream[k])
                path.push(main)
                cur = main
            }
            path.reverse()
            // A one-point stub joining a river adds nothing, and a short stream on its own is noise on the coast.
            if (joins !== undefined ? path.length < 2 : path.length < MIN_COAST_RIVER && branches.length === 0) continue
            const index = rivers.length
            finish(path, end, joins)
            for (let b = branches.length - 1; b >= 0; b--)
                stack.push({ from: branches[b], joins: index, end: receiver[branches[b]] })
        }
    }

    return rivers
}

/** Two rounds of corner cutting, keeping both ends where they are. */
function smoothRiver(points: Point[], widths: number[]) {
    let p = points
    let w = widths
    for (let round = 0; round < 2 && p.length >= 3; round++) {
        const np: Point[] = [p[0]]
        const nw: number[] = [w[0]]
        for (let k = 0; k < p.length - 1; k++) {
            const [ax, ay] = p[k]
            const [bx, by] = p[k + 1]
            if (k > 0) {
                np.push([0.75 * ax + 0.25 * bx, 0.75 * ay + 0.25 * by])
                nw.push(0.75 * w[k] + 0.25 * w[k + 1])
            }
            if (k < p.length - 2) {
                np.push([0.25 * ax + 0.75 * bx, 0.25 * ay + 0.75 * by])
                nw.push(0.25 * w[k] + 0.75 * w[k + 1])
            }
        }
        np.push(p[p.length - 1])
        nw.push(w[w.length - 1])
        p = np
        w = nw
    }
    return { points: p, widths: w }
}

/**
 * Lakes where the carved land holds water: pits the priority-flood had to
 * fill, deep enough and fed by enough flow to count. A cell is lake when
 * most of its grid points are.
 */
export function identifyGridLakes(graph: CellGraph, terrain: TerrainGrid, densityPercent: number): Lake[] {
    const { cols, rows, land, lakeDepth, flow, cell } = terrain
    const n = land.length
    const threshold = gridRiverThreshold(terrain, densityPercent)
    const comp = new Int32Array(n).fill(-1)
    const queue = new Int32Array(n)
    const keep: boolean[] = []

    for (let s = 0; s < n; s++) {
        if (comp[s] !== -1 || !land[s] || lakeDepth[s] <= LAKE_DEPTH) continue
        const id = keep.length
        let head = 0
        let tail = 0
        queue[tail++] = s
        comp[s] = id
        let size = 0
        let most = 0
        while (head < tail) {
            const i = queue[head++]
            size++
            if (flow[i] > most) most = flow[i]
            const x = i % cols
            const y = (i - x) / cols
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const nx = x + dx
                    const ny = y + dy
                    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
                    const j = ny * cols + nx
                    if (comp[j] !== -1 || !land[j] || lakeDepth[j] <= LAKE_DEPTH) continue
                    comp[j] = id
                    queue[tail++] = j
                }
            }
        }
        keep.push(size >= 6 && most >= threshold)
    }

    const total = new Int32Array(graph.cellCount)
    const wet = new Int32Array(graph.cellCount)
    const cellComp = new Int32Array(graph.cellCount).fill(-1)
    for (let i = 0; i < n; i++) {
        if (!land[i]) continue
        total[cell[i]]++
        if (comp[i] !== -1 && keep[comp[i]]) {
            wet[cell[i]]++
            if (cellComp[cell[i]] === -1) cellComp[cell[i]] = comp[i]
        }
    }
    const byComp = new Map<number, number[]>()
    for (let c = 0; c < graph.cellCount; c++) {
        if (cellComp[c] === -1 || wet[c] * 2 < total[c]) continue
        const list = byComp.get(cellComp[c])
        if (list) list.push(c)
        else byComp.set(cellComp[c], [c])
    }
    return [...byComp.keys()]
        .sort((a, b) => a - b)
        .map((id) => {
            const cells = byComp.get(id) as number[]
            let x = 0
            let y = 0
            for (const c of cells) {
                x += graph.points[c][0]
                y += graph.points[c][1]
            }
            return { cells, center: [x / cells.length, y / cells.length] as Point }
        })
}
