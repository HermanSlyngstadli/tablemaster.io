import { CellGraph } from './graph'
import { Point } from './points'

// Rounding precision (decimal places) used to match up shared vertices
// between two neighboring cells' polygons. Cell spacing is always well
// above this, so it never merges genuinely distinct vertices.
const PRECISION = 2

type Segment = [Point, Point]

/*
 * Every edge two cells share, found once per cell graph: matching up the
 * cells' corners by text key is most of the work of tracing a border, and
 * it's the same for every border on one map. Edges are kept in the order
 * they were first met, and each corner gets a number, so tracing gives
 * exactly the paths the text keys gave.
 */
interface SharedEdges {
    segments: Segment[]
    cellA: Int32Array
    cellB: Int32Array
    /** The corner number at each segment's two ends. */
    from: Int32Array
    to: Int32Array
    corners: number
}

/** A coordinate in hundredths, rounded as toFixed(PRECISION) rounds it. */
const hundredths = (v: number) => {
    const scaled = v * 100
    // Near a tie, multiplying can round the other way: ask toFixed.
    if (Math.abs(scaled - Math.floor(scaled) - 0.5) < 1e-6) return Math.round(Number(v.toFixed(PRECISION)) * 100)
    return Math.round(scaled)
}

/** Numbers each distinct pair of non-negative whole numbers in the order first asked for. */
class PairTable {
    private keysA: Int32Array
    private keysB: Int32Array
    private ids: Int32Array
    private mask: number
    size = 0

    constructor(capacity: number) {
        let slots = 16
        while (slots < capacity * 2) slots *= 2
        this.keysA = new Int32Array(slots)
        this.keysB = new Int32Array(slots)
        this.ids = new Int32Array(slots).fill(-1)
        this.mask = slots - 1
    }

    idFor(a: number, b: number): number {
        let slot = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) & this.mask
        for (;;) {
            const id = this.ids[slot]
            if (id === -1) {
                this.keysA[slot] = a
                this.keysB[slot] = b
                this.ids[slot] = this.size
                return this.size++
            }
            if (this.keysA[slot] === a && this.keysB[slot] === b) return id
            slot = (slot + 1) & this.mask
        }
    }
}

const sharedEdgesCache = new WeakMap<CellGraph, SharedEdges>()

function sharedEdges(graph: CellGraph): SharedEdges {
    const cached = sharedEdgesCache.get(graph)
    if (cached) return cached

    let sides = 0
    for (const poly of graph.polygons) if (poly && poly.length >= 2) sides += poly.length

    // Corners and edges are each found by a pair of whole numbers, in a
    // table sized for every polygon side: much quicker than Maps here.
    const corners = new PairTable(sides)
    const edges = new PairTable(sides)
    const segments: Segment[] = []
    const cellA: number[] = []
    const cellB: number[] = []
    const from: number[] = []
    const to: number[] = []
    const seen: number[] = []

    for (let cell = 0; cell < graph.cellCount; cell++) {
        const poly = graph.polygons[cell]
        if (!poly || poly.length < 2) continue

        for (let i = 0; i < poly.length; i++) {
            const a = poly[i]
            const b = poly[(i + 1) % poly.length]
            const ka = corners.idFor(hundredths(a[0]), hundredths(a[1]))
            const kb = corners.idFor(hundredths(b[0]), hundredths(b[1]))
            const edge = ka < kb ? edges.idFor(ka, kb) : edges.idFor(kb, ka)

            if (edge < segments.length) {
                if (seen[edge]++ === 1) cellB[edge] = cell
            } else {
                segments.push([a, b])
                cellA.push(cell)
                cellB.push(-1)
                from.push(ka)
                to.push(kb)
                seen.push(1)
            }
        }
    }

    // Only edges between exactly two cells; one met once is on the map's edge.
    const keep: number[] = []
    for (let e = 0; e < segments.length; e++) if (seen[e] === 2) keep.push(e)
    const result: SharedEdges = {
        segments: keep.map((e) => segments[e]),
        cellA: Int32Array.from(keep, (e) => cellA[e]),
        cellB: Int32Array.from(keep, (e) => cellB[e]),
        from: Int32Array.from(keep, (e) => from[e]),
        to: Int32Array.from(keep, (e) => to[e]),
        corners: corners.size,
    }
    sharedEdgesCache.set(graph, result)
    return result
}

// Traces every boundary between two cells that satisfy `isBoundary` into
// continuous polylines, independent of the underlying (jagged) Voronoi cell
// edges. Each Voronoi edge borders exactly two cells (or one, at the map's
// clip rectangle). A coastline's predicate is "does land/water disagree"; a
// political border's is "are both land, but owned by different states" —
// which a plain group-inequality can't express (it would also draw a
// border along every coastline, since land and water are always
// differently "owned"), hence a full predicate rather than a group key.
//
// A Voronoi vertex is shared by exactly 3 cells, so with a binary predicate
// at most 2 of its 3 edges can ever be a boundary — chains never branch.
// With more than two groups (regions/states), a vertex can be a genuine
// three-way border point; stitchSegments below still handles that
// correctly, it just emits more (shorter) polylines through it rather than
// one continuous one, which is harmless for rendering.
export function traceBoundaries(graph: CellGraph, isBoundary: (cellA: number, cellB: number) => boolean): Point[][] {
    const edges = sharedEdges(graph)
    const picked: number[] = []
    for (let e = 0; e < edges.segments.length; e++) if (isBoundary(edges.cellA[e], edges.cellB[e])) picked.push(e)
    return stitchSegments(edges, picked)
}

function stitchSegments(edges: SharedEdges, picked: number[]): Point[][] {
    const { segments, from, to } = edges

    // The picked edges at each corner, in the order picked.
    const atCorner = new Map<number, number[]>()
    for (const e of picked) {
        for (const c of [from[e], to[e]]) {
            const list = atCorner.get(c)
            if (list) list.push(e)
            else atCorner.set(c, [e])
        }
    }
    const used = new Set<number>()

    const nextUnusedFrom = (corner: number, exclude: number): number => {
        const candidates = atCorner.get(corner)
        if (!candidates) return -1
        for (const e of candidates) if (e !== exclude && !used.has(e)) return e
        return -1
    }

    const paths: Point[][] = []
    const safetyLimit = picked.length + 2

    for (const start of picked) {
        if (used.has(start)) continue
        used.add(start)

        const path: Point[] = [segments[start][0], segments[start][1]]
        let tailCorner = to[start]
        let headCorner = from[start]

        let current = start
        while (path.length < safetyLimit) {
            const next = nextUnusedFrom(tailCorner, current)
            if (next === -1) break
            used.add(next)
            const forward = from[next] === tailCorner
            path.push(forward ? segments[next][1] : segments[next][0])
            tailCorner = forward ? to[next] : from[next]
            current = next
        }

        current = start
        while (path.length < safetyLimit) {
            const prev = nextUnusedFrom(headCorner, current)
            if (prev === -1) break
            used.add(prev)
            const forward = from[prev] === headCorner
            path.unshift(forward ? segments[prev][1] : segments[prev][0])
            headCorner = forward ? to[prev] : from[prev]
            current = prev
        }

        paths.push(path)
    }

    return paths
}

// Chaikin corner-cutting: turns a straight-edge Voronoi boundary into a
// smooth curve without touching the underlying cell data — a purely
// rendering-time detail pass. Shared by coastlines, region borders, and
// state borders alike.
export function smoothPath(path: Point[], iterations: number): Point[] {
    let current = path
    for (let iter = 0; iter < iterations && current.length >= 3; iter++) {
        const next: Point[] = [current[0]]
        for (let i = 0; i < current.length - 1; i++) {
            const [x1, y1] = current[i]
            const [x2, y2] = current[i + 1]
            next.push([x1 * 0.75 + x2 * 0.25, y1 * 0.75 + y2 * 0.25])
            next.push([x1 * 0.25 + x2 * 0.75, y1 * 0.25 + y2 * 0.75])
        }
        next.push(current[current.length - 1])
        current = next
    }
    return current
}
