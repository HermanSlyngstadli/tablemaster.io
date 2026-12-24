import { MapModel } from './generate'
import { ClimateModel, ClimateModelV2 } from './climate'
import { colorForBiomeCell, colorForCell, colorForCellV2, LAKE_COLOR, LAKE_COLOR_V2, WATER_COLOR_V2 } from './colors'
import { smoothPath } from './boundaries'
import { Point } from './points'
import { createNoise2D } from 'simplex-noise'
import { createRng } from './rng'

/*
 * The land as a picture, with the cells out of sight.
 *
 * The Voronoi cells are still what the map is made of: every colour and
 * height here comes from a cell. They are only drawn differently. Instead of
 * filling each cell with one flat colour, the colours of neighbouring cells
 * blend across the Delaunay triangles that join their centres, so a forest
 * fades into the steppe beside it.
 *
 * Land and water follow one rule, shared by the picture and the coast:
 * across each triangle, land counts 1 and water 0, blended the same way;
 * where that passes one half is land. So the shore runs through the middle
 * between a land cell and a water cell, which is where the cells' own
 * border lies, but in a smooth line rather than the cells' zigzag.
 *
 * Made in the worker, as raw pixels, so the page only has to show them.
 */

export interface TerrainImage {
    /** Where the picture starts on the map, in map units. */
    x: number
    y: number
    width: number
    height: number
    /** Map units per pixel. */
    scale: number
    pixels: Uint8ClampedArray
    /** 1 for each land pixel: washes over the land are cut to the same shore. */
    land: Uint8Array
}

/** A part of the map to paint: its corner in map units, its size in pixels, and map units per pixel. */
export type TerrainRegion = { x: number; y: number; width: number; height: number; scale: number }

/** Map units per pixel of the picture of the whole map. Closer views are painted on request. */
const PIXEL = 1

// Light from the north-west, as in the map style mockup.
const LIGHT = [-0.55, -0.55, 0.63]
const RELIEF = 0.5 // vertical exaggeration: height units per map unit

const DEEP_V2 = [0x5a, 0x86, 0xa0]
const SHALLOW_V2 = [1, 3, 5].map((k) => parseInt(WATER_COLOR_V2.slice(k, k + 2), 16))
/*
 * Version 2 sea: shallow at the shore, deepening with distance from the
 * land, measured straight across the water in map units for every pixel
 * (not cell by cell, which drew the cells' triangles as streaks). A faint,
 * slow swell keeps the open sea from looking flat.
 */
const SEA_DEEP_AT = 95 // map units from land where the sea is at its deepest
const SEA_SWELL = 0.07 // how much the swell lightens or darkens it
const SEA_SWELL_WAVELENGTH = 260
const SEA_SEED = 6151903

/*
 * Shadows come from the carved grid, a point every 4 map units, through a
 * smooth surface worked out for each pixel, so they stay sharp up close.
 * A faint seeded texture of small ridges is added to the slopes, strongest
 * in the mountains; each size shows only once pixels are small enough for
 * it. The same seed always gives the same texture; nothing else reads it.
 */
const DETAIL_WAVELENGTHS = [16, 8, 4] // map units: none finer, so slopes roughen without crinkling
const DETAIL_SLOPE = 0.035 // steepness each wave adds, as height per map unit, in the mountains
const DETAIL_SEED = 4256249
const SHADE_SMOOTHING = 1 // light blurs of the carved heights before they're shaded

const rgbCache = new Map<string, number[]>()
const rgb = (hex: string) => {
    let c = rgbCache.get(hex)
    if (!c) {
        c = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
        rgbCache.set(hex, c)
    }
    return c
}

/** 1 for each cell drawn as water: the sea, and lakes when shown. */
export function waterCells(model: MapModel, lakeCells: ReadonlySet<number>) {
    const { heights, config } = model
    const water = new Uint8Array(heights.length)
    for (let c = 0; c < heights.length; c++) water[c] = heights[c] < config.seaLevel || lakeCells.has(c) ? 1 : 0
    return water
}

/** The picture of the whole map, at one pixel per map unit. */
export function paintTerrain(
    model: MapModel,
    climate: ClimateModel | ClimateModelV2,
    lakeCells: ReadonlySet<number>,
    showBiomes: boolean,
    shore: Point[][]
): TerrainImage {
    const { width, height } = model.graph
    return paintRegion(model, climate, lakeCells, showBiomes, shore, {
        x: 0,
        y: 0,
        width: Math.ceil(width / PIXEL),
        height: Math.ceil(height / PIXEL),
        scale: PIXEL,
    })
}

/**
 * Any part of the map at any resolution: the whole map once, and the view
 * again, sharp, when someone zooms in. Pixel (px, py) shows map point
 * (x + (px + 0.5) · scale, y + (py + 0.5) · scale).
 */
export function paintRegion(
    model: MapModel,
    climate: ClimateModel | ClimateModelV2,
    lakeCells: ReadonlySet<number>,
    showBiomes: boolean,
    shore: Point[][],
    region: TerrainRegion
): TerrainImage {
    const { graph, heights, config, terrain } = model
    const sea = config.seaLevel
    const v2 = terrain && 'band' in climate ? climate : null
    const n = graph.cellCount
    const water = waterCells(model, lakeCells)
    const { width, height, scale } = region
    const left = region.x
    const top = region.y

    // On version 2 maps the sea deepens with distance from the shore, as on a printed atlas.
    const seaDepth = v2 && terrain ? seaDepthField(model, terrain) : null

    // Each cell's colour, once.
    const color = new Float32Array(n * 3)
    for (let c = 0; c < n; c++) {
        let value: number[]
        if (lakeCells.has(c)) value = rgb(v2 ? LAKE_COLOR_V2 : LAKE_COLOR)
        else if (seaDepth && heights[c] < sea) value = SHALLOW_V2
        else if (!showBiomes) value = rgb(colorForCell(heights[c], sea))
        else if (v2) value = rgb(colorForCellV2(heights[c], sea, v2.biome[c], v2.band[c], v2.marsh[c] === 1))
        else value = rgb(colorForBiomeCell(heights[c], sea, climate.biome[c]))
        color[c * 3] = value[0]
        color[c * 3 + 1] = value[1]
        color[c * 3 + 2] = value[2]
    }

    // Land is what the drawn shore encloses, so picture and coastline agree at any zoom.
    const land = shoreMask(shore, region) ?? new Uint8Array(width * height)
    const fromShore = land.length > 0 && shore.length > 0 && shore.every(closed)

    const pixels = new Uint8ClampedArray(width * height * 4)
    const done = new Uint8Array(width * height)
    // Water pixels that belong to a lake rather than the sea.
    const lake = new Uint8Array(width * height)
    const { triangles } = graph.delaunay
    const pts = graph.points
    const right = left + width * scale
    const bottom = top + height * scale

    const span = { from: 0, to: 0 }
    for (let t = 0; t < triangles.length; t += 3) {
        const a = triangles[t]
        const b = triangles[t + 1]
        const c = triangles[t + 2]
        const [ax, ay] = pts[a]
        const [bx, by] = pts[b]
        const [cx, cy] = pts[c]
        if (Math.max(ax, bx, cx) < left || Math.min(ax, bx, cx) > right) continue
        if (Math.max(ay, by, cy) < top || Math.min(ay, by, cy) > bottom) continue
        const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if (Math.abs(det) < 1e-12) continue
        const la = 1 - water[a]
        const lb = 1 - water[b]
        const lc = 1 - water[c]
        const x0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - left) / scale - 0.5))
        const x1 = Math.min(width - 1, Math.floor((Math.max(ax, bx, cx) - left) / scale - 0.5))
        const y0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - top) / scale - 0.5))
        const y1 = Math.min(height - 1, Math.floor((Math.max(ay, by, cy) - top) / scale - 0.5))
        for (let py = y0; py <= y1; py++) {
            const my = top + (py + 0.5) * scale
            // Only the stretch of this row inside the triangle, a pixel wider each side for safety.
            span.from = Infinity
            span.to = -Infinity
            crossing(span, my, ax, ay, bx, by)
            crossing(span, my, bx, by, cx, cy)
            crossing(span, my, cx, cy, ax, ay)
            const { from, to } = span
            if (from > to) continue
            const start = Math.max(x0, Math.ceil((from - left) / scale - 0.5) - 1)
            const end = Math.min(x1, Math.floor((to - left) / scale - 0.5) + 1)
            for (let px = start; px <= end; px++) {
                const i = py * width + px
                if (done[i]) continue
                const mx = left + (px + 0.5) * scale
                const w1 = ((by - cy) * (mx - cx) + (cx - bx) * (my - cy)) / det
                const w2 = ((cy - ay) * (mx - cx) + (ax - cx) * (my - cy)) / det
                const w3 = 1 - w1 - w2
                if (w1 < -1e-9 || w2 < -1e-9 || w3 < -1e-9) continue
                done[i] = 1
                const isLand = fromShore ? land[i] === 1 : w1 * la + w2 * lb + w3 * lc >= 0.5
                land[i] = isLand ? 1 : 0
                // Open sea is coloured by its depth afterwards.
                if (!isLand && seaDepth && !lake[i] && !lakeNear(lakeCells, water, a, b, c, w1, w2, w3)) {
                    pixels[i * 4 + 3] = 255
                    continue
                }
                if (!isLand && lakeNear(lakeCells, water, a, b, c, w1, w2, w3)) lake[i] = 1
                if (isLand) paintPixel(pixels, i, color, a, b, c, w1, w2, w3, la, lb, lc)
                else paintPixel(pixels, i, color, a, b, c, w1, w2, w3, 1 - la, 1 - lb, 1 - lc)
            }
        }
    }

    // The thin strip at the map's edge outside every triangle takes its nearest cell's colour.
    let hint = 0
    for (let i = 0; i < width * height; i++) {
        if (done[i]) continue
        const mx = left + ((i % width) + 0.5) * scale
        const my = top + (Math.floor(i / width) + 0.5) * scale
        hint = graph.delaunay.find(mx, my, hint)
        if (!fromShore) land[i] = 1 - water[hint]
        if (lakeCells.has(hint)) lake[i] = 1
        const o = i * 4
        pixels[o] = color[hint * 3]
        pixels[o + 1] = color[hint * 3 + 1]
        pixels[o + 2] = color[hint * 3 + 2]
        pixels[o + 3] = 255
    }

    if (seaDepth) paintSea(seaDepth, region, land, lake, pixels)
    if (terrain) shadeLand(model, terrain, region, land, pixels)
    return { x: left, y: top, width, height, scale, pixels, land }
}

/** Widens `span` to where the row at `my` crosses the edge from (x0, y0) to (x1, y1), if it does. */
function crossing(span: { from: number; to: number }, my: number, x0: number, y0: number, x1: number, y1: number) {
    if ((my < y0 && my < y1) || (my > y0 && my > y1)) return
    if (y0 === y1) {
        span.from = Math.min(span.from, x0, x1)
        span.to = Math.max(span.to, x0, x1)
        return
    }
    const x = x0 + ((my - y0) * (x1 - x0)) / (y1 - y0)
    if (x < span.from) span.from = x
    if (x > span.to) span.to = x
}

/** Whether a water pixel belongs to a lake: its nearest water corner is one. */
function lakeNear(
    lakeCells: ReadonlySet<number>,
    water: Uint8Array,
    a: number,
    b: number,
    c: number,
    w1: number,
    w2: number,
    w3: number
) {
    if (!lakeCells.size) return false
    const wa = water[a] ? w1 : -1
    const wb = water[b] ? w2 : -1
    const wc = water[c] ? w3 : -1
    return lakeCells.has(wa >= wb && wa >= wc ? a : wb >= wc ? b : c)
}

const closed = (line: Point[]) =>
    line.length > 2 && line[0][0] === line[line.length - 1][0] && line[0][1] === line[line.length - 1][1]

/** Blends a triangle's corner colours, counting only the corners on the pixel's side of the shore. */
function paintPixel(
    pixels: Uint8ClampedArray,
    i: number,
    color: Float32Array,
    a: number,
    b: number,
    c: number,
    w1: number,
    w2: number,
    w3: number,
    sideA: number,
    sideB: number,
    sideC: number
) {
    let ka = w1 * sideA
    let kb = w2 * sideB
    let kc = w3 * sideC
    let sum = ka + kb + kc
    // Just past the middle line the smoothed shore can bend into a triangle with no corner on its side.
    if (sum <= 0) {
        ka = w1
        kb = w2
        kc = w3
        sum = 1
    }
    ka /= sum
    kb /= sum
    kc /= sum
    const o = i * 4
    pixels[o] = ka * color[a * 3] + kb * color[b * 3] + kc * color[c * 3]
    pixels[o + 1] = ka * color[a * 3 + 1] + kb * color[b * 3 + 1] + kc * color[c * 3 + 1]
    pixels[o + 2] = ka * color[a * 3 + 2] + kb * color[b * 3 + 2] + kc * color[c * 3 + 2]
    pixels[o + 3] = 255
}

/**
 * Which pixels lie inside the shore lines, counting crossings along each
 * row: inside a coast is land, inside a lake within it water again. Only
 * when every line closes on itself; otherwise null, and the triangles decide.
 */
function shoreMask(shore: Point[][], region: TerrainRegion): Uint8Array | null {
    if (!shore.length || !shore.every(closed)) return null
    const { width, height, scale } = region
    const mask = new Uint8Array(width * height)
    type Edge = { y0: number; y1: number; x0: number; slope: number }
    const edges: Edge[] = []
    for (const line of shore) {
        for (let k = 0; k < line.length - 1; k++) {
            let [x0, y0] = line[k]
            let [x1, y1] = line[k + 1]
            if (y0 === y1) continue
            if (y0 > y1) [x0, y0, x1, y1] = [x1, y1, x0, y0]
            edges.push({ y0, y1, x0, slope: (x1 - x0) / (y1 - y0) })
        }
    }
    edges.sort((p, q) => p.y0 - q.y0)
    let next = 0
    let active: Edge[] = []
    const xs: number[] = []
    for (let py = 0; py < height; py++) {
        const my = region.y + (py + 0.5) * scale
        while (next < edges.length && edges[next].y0 <= my) active.push(edges[next++])
        active = active.filter((e) => e.y1 > my)
        xs.length = 0
        for (const e of active) if (e.y0 <= my) xs.push(e.x0 + (my - e.y0) * e.slope)
        xs.sort((p, q) => p - q)
        for (let k = 0; k + 1 < xs.length; k += 2) {
            const from = Math.max(0, Math.ceil((xs[k] - region.x) / scale - 0.5))
            const to = Math.min(width - 1, Math.floor((xs[k + 1] - region.x) / scale - 0.5))
            if (to >= from) mask.fill(1, py * width + from, py * width + to + 1)
        }
    }
    return mask
}

const detailNoise = new WeakMap<MapModel, ReturnType<typeof createNoise2D>>()

/**
 * Light and shadow on the land: from the carved grid, plus the fine detail
 * that the pixel size can show.
 */
function shadeLand(
    model: MapModel,
    terrain: NonNullable<MapModel['terrain']>,
    region: TerrainRegion,
    land: Uint8Array,
    pixels: Uint8ClampedArray
) {
    const { width, height, scale } = region
    const sea = model.config.seaLevel

    // Which waves of detail this pixel size can show, faded in from 4 to 10 pixels a wave.
    const waves = DETAIL_WAVELENGTHS.map((wavelength) => ({
        wavelength,
        weight: Math.min(1, Math.max(0, (wavelength / scale - 4) / 6)),
    })).filter((w) => w.weight > 0)

    // Detail slope on a lattice every k pixels, a quarter of the finest wave
    // shown, blended between: the waves are smooth at that spacing.
    let detail: { k: number; cols: number; gx: Float32Array; gy: Float32Array } | null = null
    if (waves.length) {
        let noise = detailNoise.get(model)
        if (!noise) {
            noise = createNoise2D(createRng(model.config.seed + DETAIL_SEED))
            detailNoise.set(model, noise)
        }
        const k = Math.max(1, Math.floor(waves[waves.length - 1].wavelength / scale / 4))
        const cols = Math.ceil(width / k) + 3
        const rows = Math.ceil(height / k) + 3
        const h = new Float32Array(cols * rows)
        for (let j = 0; j < rows; j++) {
            const my = region.y + ((j - 1) * k + 0.5) * scale
            for (let i = 0; i < cols; i++) {
                const mx = region.x + ((i - 1) * k + 0.5) * scale
                const height = sampleGrid(terrain.elevation, terrain, mx, my) - sea
                if (height <= 0) continue
                const mountain = Math.min(1, height / 40)
                let sum = 0
                for (const wave of waves) {
                    const ridge = 1 - Math.abs(noise(mx / wave.wavelength, my / wave.wavelength))
                    // Small waves are fainter, so the fine detail roughens the slopes without crumpling them.
                    const amplitude = wave.wavelength * (wave.wavelength / 16) ** 0.4
                    sum += wave.weight * amplitude * (ridge * ridge - 0.45)
                }
                h[j * cols + i] = DETAIL_SLOPE * (0.2 + mountain) * sum
            }
        }
        const gx = new Float32Array(cols * rows)
        const gy = new Float32Array(cols * rows)
        const span = 2 * k * scale
        for (let j = 1; j < rows - 1; j++) {
            for (let i = 1; i < cols - 1; i++) {
                const q = j * cols + i
                gx[q] = (h[q + 1] - h[q - 1]) / span
                gy[q] = (h[q + cols] - h[q - cols]) / span
            }
        }
        detail = { k, cols, gx, gy }
    }

    // The land's slope at each pixel, from a smooth surface through the carved
    // grid's points (see cubicTaps), so shadows stay sharp and clean up close.
    const { cols: gridCols, rows: gridRows, step } = terrain
    const elevation = shadingHeights(terrain)
    const across = cubicTaps(width, gridCols, region.x, scale, step)
    const down = cubicTaps(height, gridRows, region.y, scale, step)
    for (let py = 0; py < height; py++) {
        for (let px = 0; px < width; px++) {
            const i = py * width + px
            if (!land[i]) continue
            let sx = 0
            let sy = 0
            for (let j = 0; j < 4; j++) {
                const row = down.index[py * 4 + j] * gridCols
                let value = 0
                let slope = 0
                for (let k = 0; k < 4; k++) {
                    const e = elevation[row + across.index[px * 4 + k]]
                    value += across.weight[px * 4 + k] * e
                    slope += across.slope[px * 4 + k] * e
                }
                sx += down.weight[py * 4 + j] * slope
                sy += down.slope[py * 4 + j] * value
            }
            if (detail) {
                const { k, cols, gx, gy } = detail
                const u = px / k + 1
                const v = py / k + 1
                const i0 = Math.floor(u)
                const j0 = Math.floor(v)
                const fu = u - i0
                const fv = v - j0
                const q = j0 * cols + i0
                const w00 = (1 - fu) * (1 - fv)
                const w10 = fu * (1 - fv)
                const w01 = (1 - fu) * fv
                const w11 = fu * fv
                sx += gx[q] * w00 + gx[q + 1] * w10 + gx[q + cols] * w01 + gx[q + cols + 1] * w11
                sy += gy[q] * w00 + gy[q + 1] * w10 + gy[q + cols] * w01 + gy[q + cols + 1] * w11
            }
            const light = lightFor(sx, sy)
            const o = i * 4
            pixels[o] *= light
            pixels[o + 1] *= light
            pixels[o + 2] *= light
        }
    }
}

const shadingCache = new WeakMap<object, Float32Array>()

/**
 * The carved heights, lightly smoothed for shading only: sharp per-pixel
 * shadows would otherwise show the grid's straight channels and steps.
 */
function shadingHeights(terrain: NonNullable<MapModel['terrain']>) {
    const cached = shadingCache.get(terrain)
    if (cached) return cached
    const { cols, rows } = terrain
    const heights = Float32Array.from(terrain.elevation)
    const next = new Float32Array(heights.length)
    for (let pass = 0; pass < SHADE_SMOOTHING; pass++) {
        // A 1-2-1 blur across, then down.
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const i = y * cols + x
                next[i] = (heights[y * cols + Math.max(0, x - 1)] + 2 * heights[i] + heights[y * cols + Math.min(cols - 1, x + 1)]) / 4
            }
        }
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const i = y * cols + x
                heights[i] = (next[Math.max(0, y - 1) * cols + x] + 2 * next[i] + next[Math.min(rows - 1, y + 1) * cols + x]) / 4
            }
        }
    }
    shadingCache.set(terrain, heights)
    return heights
}

/** How lit a slope is (height per map unit, east and south): below 1 in shadow, above 1 facing the light. */
function lightFor(sx: number, sy: number) {
    const nx = -sx * RELIEF
    const ny = -sy * RELIEF
    const lit = (nx * LIGHT[0] + ny * LIGHT[1] + LIGHT[2]) / Math.hypot(nx, ny, 1)
    return Math.min(1.22, Math.max(0.6, 1 + 1.1 * (lit - LIGHT[2])))
}

/**
 * For each pixel along one axis, the four grid points around it and their
 * weights in a smooth curve through them (Catmull-Rom), and the weights for
 * that curve's slope, per map unit. Every row of pixels shares the columns'.
 */
function cubicTaps(count: number, size: number, origin: number, scale: number, step: number) {
    const index = new Int32Array(count * 4)
    const weight = new Float32Array(count * 4)
    const slope = new Float32Array(count * 4)
    for (let p = 0; p < count; p++) {
        const g = Math.min(size - 1, Math.max(0, (origin + (p + 0.5) * scale) / step - 0.5))
        const g0 = Math.floor(g)
        const t = g - g0
        const t2 = t * t
        const t3 = t2 * t
        const w = [(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2]
        const d = [(-3 * t2 + 4 * t - 1) / 2, (9 * t2 - 10 * t) / 2, (-9 * t2 + 8 * t + 1) / 2, (3 * t2 - 2 * t) / 2]
        for (let k = 0; k < 4; k++) {
            index[p * 4 + k] = Math.min(size - 1, Math.max(0, g0 - 1 + k))
            weight[p * 4 + k] = w[k]
            slope[p * 4 + k] = d[k] / step
        }
    }
    return { index, weight, slope }
}

type SeaField = { cols: number; rows: number; step: number; depth: Float32Array }
const seaCache = new WeakMap<object, SeaField>()

/**
 * How deep the sea looks at each point of the carved grid, 0 at the shore to
 * 1 far out: from the straight-line distance to the nearest land, softened
 * so where two shores' distances meet there's no crease, plus the swell.
 */
function seaDepthField(model: MapModel, terrain: NonNullable<MapModel['terrain']>): SeaField {
    const cached = seaCache.get(terrain)
    if (cached) return cached
    const { cols, rows, step, land } = terrain
    const distance = distanceToLand(land, cols, rows)
    const blurred = boxBlur(boxBlur(boxBlur(distance, cols, rows, 3), cols, rows, 3), cols, rows, 3)
    const swell = createNoise2D(createRng(model.config.seed + SEA_SEED))
    const depth = new Float32Array(cols * rows)
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const i = y * cols + x
            const d = Math.max(0, blurred[i] * step - step / 2)
            const t = 1 - Math.exp(-2.2 * (d / SEA_DEEP_AT))
            const wave = swell((x * step) / SEA_SWELL_WAVELENGTH, (y * step) / SEA_SWELL_WAVELENGTH)
            depth[i] = Math.min(1, Math.max(0, t + SEA_SWELL * wave * t))
        }
    }
    const field = { cols, rows, step, depth }
    seaCache.set(terrain, field)
    return field
}

/**
 * Colours the sea's pixels from the depth field; lakes and land keep theirs.
 * The depth is blended smoothly from the sixteen grid points around each
 * pixel (Catmull-Rom), which leaves no creases along the grid lines as a
 * four-point blend does in so gentle a gradient. Every row of pixels has
 * the same columns, so the blend is worked out once per column and row.
 */
function paintSea(field: SeaField, region: TerrainRegion, land: Uint8Array, lake: Uint8Array, pixels: Uint8ClampedArray) {
    const { width, height, scale } = region
    const { cols, rows, step, depth } = field
    const across = cubicTaps(width, cols, region.x, scale, step)
    const down = cubicTaps(height, rows, region.y, scale, step)
    for (let py = 0; py < height; py++) {
        const r0 = down.index[py * 4] * cols
        const r1 = down.index[py * 4 + 1] * cols
        const r2 = down.index[py * 4 + 2] * cols
        const r3 = down.index[py * 4 + 3] * cols
        const v0 = down.weight[py * 4]
        const v1 = down.weight[py * 4 + 1]
        const v2 = down.weight[py * 4 + 2]
        const v3 = down.weight[py * 4 + 3]
        for (let px = 0; px < width; px++) {
            const i = py * width + px
            if (land[i] || lake[i]) continue
            let t = 0
            for (let k = 0; k < 4; k++) {
                const c = across.index[px * 4 + k]
                t +=
                    across.weight[px * 4 + k] *
                    (v0 * depth[r0 + c] + v1 * depth[r1 + c] + v2 * depth[r2 + c] + v3 * depth[r3 + c])
            }
            // A fixed dither of under one shade, so the gentle gradient doesn't step into bands.
            const dither = ((((px * 73856093) ^ (py * 19349663)) >>> 0) % 1024) / 1024 - 0.5
            const o = i * 4
            pixels[o] = SHALLOW_V2[0] + (DEEP_V2[0] - SHALLOW_V2[0]) * t + dither
            pixels[o + 1] = SHALLOW_V2[1] + (DEEP_V2[1] - SHALLOW_V2[1]) * t + dither
            pixels[o + 2] = SHALLOW_V2[2] + (DEEP_V2[2] - SHALLOW_V2[2]) * t + dither
        }
    }
}

/** Straight-line distance from each grid point to the nearest land point, in grid steps (Felzenszwalb and Huttenlocher). */
function distanceToLand(land: Uint8Array, cols: number, rows: number) {
    const INF = 1e12
    const squared = new Float64Array(cols * rows)
    for (let i = 0; i < squared.length; i++) squared[i] = land[i] ? 0 : INF
    const n = Math.max(cols, rows)
    const f = new Float64Array(n)
    const d = new Float64Array(n)
    const v = new Int32Array(n)
    const z = new Float64Array(n + 1)
    const pass = (length: number) => {
        let k = 0
        v[0] = 0
        z[0] = -INF
        z[1] = INF
        for (let q = 1; q < length; q++) {
            let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
            while (s <= z[k]) {
                k--
                s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
            }
            k++
            v[k] = q
            z[k] = s
            z[k + 1] = INF
        }
        k = 0
        for (let q = 0; q < length; q++) {
            while (z[k + 1] < q) k++
            d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]
        }
    }
    for (let x = 0; x < cols; x++) {
        for (let y = 0; y < rows; y++) f[y] = squared[y * cols + x]
        pass(rows)
        for (let y = 0; y < rows; y++) squared[y * cols + x] = d[y]
    }
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) f[x] = squared[y * cols + x]
        pass(cols)
        for (let x = 0; x < cols; x++) squared[y * cols + x] = d[x]
    }
    const distance = new Float32Array(cols * rows)
    for (let i = 0; i < distance.length; i++) distance[i] = Math.sqrt(Math.min(squared[i], (cols + rows) ** 2))
    return distance
}

/** A box blur of the given radius, rows then columns, edges held. */
function boxBlur(values: Float32Array, cols: number, rows: number, radius: number) {
    const across = new Float32Array(values.length)
    const out = new Float32Array(values.length)
    const span = 2 * radius + 1
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            let sum = 0
            for (let k = -radius; k <= radius; k++) sum += values[y * cols + Math.min(cols - 1, Math.max(0, x + k))]
            across[y * cols + x] = sum / span
        }
    }
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            let sum = 0
            for (let k = -radius; k <= radius; k++) sum += across[Math.min(rows - 1, Math.max(0, y + k)) * cols + x]
            out[y * cols + x] = sum / span
        }
    }
    return out
}


/** A grid field at a map point, blended from the four grid points around it. */
function sampleGrid(field: Float32Array, { cols, rows, step }: { cols: number; rows: number; step: number }, x: number, y: number) {
    const gx = Math.min(cols - 1.001, Math.max(0, x / step - 0.5))
    const gy = Math.min(rows - 1.001, Math.max(0, y / step - 0.5))
    const x0 = Math.floor(gx)
    const y0 = Math.floor(gy)
    const fx = gx - x0
    const fy = gy - y0
    const i = y0 * cols + x0
    return (
        (field[i] * (1 - fx) + field[i + 1] * fx) * (1 - fy) +
        (field[i + cols] * (1 - fx) + field[i + cols + 1] * fx) * fy
    )
}

/**
 * The shore under the same rule as the picture: across each triangle with
 * both land and water corners, the line where land passes one half runs
 * between the middles of its two mixed sides. Those pieces join into lines
 * round every coast and lake, then are smoothed by the coastline dial.
 */
export function traceShore(model: MapModel, lakeCells: ReadonlySet<number>, smoothing: number): Point[][] {
    const { graph } = model
    const water = waterCells(model, lakeCells)
    const n = graph.cellCount
    const pts = graph.points
    const { triangles } = graph.delaunay

    const ids = new Map<number, number>()
    const nodes: Point[] = []
    const links: number[][] = []
    const nodeFor = (a: number, b: number) => {
        const key = a < b ? a * n + b : b * n + a
        let id = ids.get(key)
        if (id === undefined) {
            id = nodes.length
            ids.set(key, id)
            nodes.push([(pts[a][0] + pts[b][0]) / 2, (pts[a][1] + pts[b][1]) / 2])
            links.push([])
        }
        return id
    }

    for (let t = 0; t < triangles.length; t += 3) {
        const v = [triangles[t], triangles[t + 1], triangles[t + 2]]
        if (water[v[0]] === water[v[1]] && water[v[1]] === water[v[2]]) continue
        const ends: number[] = []
        for (let k = 0; k < 3; k++) {
            const p = v[k]
            const q = v[(k + 1) % 3]
            if (water[p] !== water[q]) ends.push(nodeFor(p, q))
        }
        links[ends[0]].push(ends[1])
        links[ends[1]].push(ends[0])
    }

    // Each middle point joins at most two pieces: lines end only at the map's edge.
    const used = new Uint8Array(nodes.length)
    const lines: Point[][] = []
    const walk = (start: number) => {
        const line: Point[] = [nodes[start]]
        used[start] = 1
        let cur = start
        for (;;) {
            const next = links[cur].find((m) => !used[m])
            if (next === undefined) break
            used[next] = 1
            line.push(nodes[next])
            cur = next
        }
        if (links[cur].includes(start) && line.length > 2) line.push(nodes[start])
        return line
    }
    for (let s = 0; s < nodes.length; s++) if (!used[s] && links[s].length === 1) lines.push(walk(s))
    for (let s = 0; s < nodes.length; s++) if (!used[s]) lines.push(walk(s))

    return lines.filter((l) => l.length >= 2).map((l) => smoothPath(l, smoothing))
}
