import { MapModel } from '../../mapgen/generate'
import { colorForBiomeCell, colorForCell, SHALLOW_WATER_COLOR } from '../../mapgen/colors'
import { RenderOptions } from '../../mapgen/renderOptions'
import { MapLayers } from '../../mapgen/useMapLayers'

/*
 * The map as pictures, so panning and zooming stay smooth.
 *
 * Everything drawn in map space (terrain, washes, rivers, lakes, coast,
 * roads, borders) is turned into a handful of Path2Ds once per data change:
 * one fill per colour instead of one per cell. Those are drawn into cached
 * canvases, and a frame only copies the caches and draws the labels and
 * markers on top. The caches are drawn again only when the data changes or
 * a pan or zoom settles.
 */

export type Transform = { x: number; y: number; scale: number }

type Point = readonly [number, number] | number[]

export type Scene = {
    terrain: [color: string, path: Path2D][]
    /** Translucent colour washes: cultures first, then kingdoms over them. */
    washes: { alpha: number; fills: [color: string, path: Path2D][] }[]
    cellBorders: Path2D | null
    coast: Path2D | null
    /** River segments, grouped by width in screen pixels. */
    rivers: [width: number, path: Path2D][]
    roads: Path2D | null
    cultureBorders: Path2D | null
    regionBorders: Path2D | null
    kingdomBorders: Path2D | null
}

/** Rivers get wider with flux; widths are screen pixels, so they don't grow with zoom. */
export function riverWidth(flux: number): number {
    return Math.min(6, Math.max(0.6, Math.sqrt(flux) * 0.25))
}

const LAKE_COLOR = '#2f6690'

/*
 * Paths are written as SVG path data and parsed once: Chrome builds a
 * Path2D of thousands of shapes from moveTo/lineTo calls about 30 times
 * slower (450 ms for every cell against 14 ms).
 */
const polygonData = (poly: Point[]) => {
    let d = `M${poly[0][0]} ${poly[0][1]}`
    for (let p = 1; p < poly.length; p++) d += `L${poly[p][0]} ${poly[p][1]}`
    return d + 'Z'
}

const lineData = (line: Point[]) => {
    let d = `M${line[0][0]} ${line[0][1]}`
    for (let p = 1; p < line.length; p++) d += `L${line[p][0]} ${line[p][1]}`
    return d
}

const linesPath = (lines: Point[][]) =>
    new Path2D(
        lines
            .filter((l) => l.length >= 2)
            .map(lineData)
            .join('')
    )

/** Shapes collected per key (a colour, a width), each group made one path. */
const grouped = <K>() => {
    const groups = new Map<K, string[]>()
    return {
        add: (key: K, data: string) => {
            const list = groups.get(key)
            if (list) list.push(data)
            else groups.set(key, [data])
        },
        list: (): [K, Path2D][] => [...groups].map(([key, list]) => [key, new Path2D(list.join(''))]),
    }
}

export function buildScene(model: MapModel, options: RenderOptions, layers: MapLayers, coastline: Point[][]): Scene {
    const { graph, heights, config } = model
    const { lakeCells, climate, regions, politics } = layers

    const terrain = grouped<string>()
    const cultureWash = grouped<string>()
    const kingdomWash = grouped<string>()
    const cellBorders: string[] = []

    for (let i = 0; i < graph.cellCount; i++) {
        const poly = graph.polygons[i]
        if (!poly || poly.length < 3) continue
        const d = polygonData(poly)
        terrain.add(
            options.showLakes && lakeCells.has(i)
                ? LAKE_COLOR
                : options.showBiomes
                ? colorForBiomeCell(heights[i], config.seaLevel, climate.biome[i])
                : colorForCell(heights[i], config.seaLevel),
            d
        )
        if (options.showRegions && regions.owner[i] !== -1) cultureWash.add(regions.regions[regions.owner[i]].color, d)
        if (options.showStates && politics.owner[i] !== -1)
            kingdomWash.add(politics.byId.get(politics.owner[i])?.color ?? '#888', d)
        if (options.showCellBorders) cellBorders.push(d)
    }

    const rivers = grouped<number>()
    if (options.showRivers) {
        for (const river of layers.rivers) {
            for (let p = 0; p < river.points.length - 1; p++) {
                const width = riverWidth((river.widths[p] + river.widths[p + 1]) / 2)
                rivers.add(width, lineData([river.points[p], river.points[p + 1]]))
            }
        }
    }

    return {
        terrain: terrain.list(),
        washes: [
            { alpha: 0.22, fills: cultureWash.list() },
            { alpha: 0.2, fills: kingdomWash.list() },
        ],
        cellBorders: options.showCellBorders ? new Path2D(cellBorders.join('')) : null,
        coast: options.showCoastline ? linesPath(coastline) : null,
        rivers: rivers.list(),
        roads: options.showRoads ? linesPath(layers.roads.map((r) => r.points)) : null,
        cultureBorders: options.showRegions ? linesPath(regions.borders) : null,
        regionBorders: options.showProvinces ? linesPath(layers.provinces.borders) : null,
        kingdomBorders: options.showStates ? linesPath(politics.borders) : null,
    }
}

/**
 * Draws the scene into a context already set to map space. `scale` is the
 * zoom it will be seen at, so lines keep the same width on screen.
 */
export function paintScene(ctx: CanvasRenderingContext2D, scene: Scene, scale: number) {
    for (const [color, path] of scene.terrain) {
        ctx.fillStyle = color
        ctx.fill(path)
    }
    for (const wash of scene.washes) {
        ctx.globalAlpha = wash.alpha
        for (const [color, path] of wash.fills) {
            ctx.fillStyle = color
            ctx.fill(path)
        }
    }
    ctx.globalAlpha = 1

    if (scene.cellBorders) {
        // Drawn cell by cell, every shared edge was stroked twice at 0.15;
        // one stroke of all edges needs about 0.22 to look the same.
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)'
        ctx.lineWidth = 0.5 / scale
        ctx.lineJoin = 'miter'
        ctx.stroke(scene.cellBorders)
    }

    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    if (scene.coast) {
        ctx.strokeStyle = '#12324a'
        ctx.lineWidth = 2 / scale
        ctx.stroke(scene.coast)
    }

    // Same colour as shallow water, so a river blends into the coast
    // instead of changing colour right at the mouth.
    ctx.strokeStyle = SHALLOW_WATER_COLOR
    for (const [width, path] of scene.rivers) {
        ctx.lineWidth = width / scale
        ctx.stroke(path)
    }

    const dashed = (path: Path2D | null, dash: [number, number], color: string, width: number) => {
        if (!path) return
        ctx.setLineDash([dash[0] / scale, dash[1] / scale])
        ctx.strokeStyle = color
        ctx.lineWidth = width / scale
        ctx.stroke(path)
        ctx.setLineDash([])
    }
    dashed(scene.roads, [5, 3], 'rgba(20, 16, 14, 0.9)', 1.8)
    dashed(scene.cultureBorders, [6, 4], 'rgba(40, 40, 40, 0.55)', 1.5)
    dashed(scene.regionBorders, [5, 3], 'rgba(25, 20, 15, 0.8)', 1.6)

    if (scene.kingdomBorders) {
        ctx.strokeStyle = 'rgba(20, 20, 20, 0.75)'
        ctx.lineWidth = 2.5 / scale
        ctx.stroke(scene.kingdomBorders)
    }
}

/**
 * A cached picture of part of the scene, drawn for one view. Map point m
 * sits at device pixel `dpr * (scale * m + x) - left` in it, so drawn back
 * in the view it was made for, it lands on whole pixels and stays crisp.
 */
export type Picture = {
    canvas: HTMLCanvasElement
    scale: number
    x: number
    y: number
    left: number
    top: number
    width: number
    height: number
}

export type DeviceRect = { left: number; top: number; width: number; height: number }

/** Where the whole map lands, in device pixels, for a view. */
export function mapRect(t: Transform, mapWidth: number, mapHeight: number, dpr: number): DeviceRect {
    const left = Math.floor(dpr * t.x)
    const top = Math.floor(dpr * t.y)
    return {
        left,
        top,
        width: Math.ceil(dpr * (t.x + t.scale * mapWidth)) - left,
        height: Math.ceil(dpr * (t.y + t.scale * mapHeight)) - top,
    }
}

export function intersect(a: DeviceRect, b: DeviceRect): DeviceRect | null {
    const left = Math.max(a.left, b.left)
    const top = Math.max(a.top, b.top)
    const right = Math.min(a.left + a.width, b.left + b.width)
    const bottom = Math.min(a.top + a.height, b.top + b.height)
    return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null
}

export function paintPicture(scene: Scene, t: Transform, rect: DeviceRect, dpr: number, reuse?: Picture | null) {
    const canvas = reuse?.canvas ?? document.createElement('canvas')
    // Setting the size clears it, even when it doesn't change.
    canvas.width = rect.width
    canvas.height = rect.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.setTransform(dpr * t.scale, 0, 0, dpr * t.scale, dpr * t.x - rect.left, dpr * t.y - rect.top)
    paintScene(ctx, scene, t.scale)
    return { canvas, scale: t.scale, x: t.x, y: t.y, ...rect } satisfies Picture
}

/** Copies a picture into a frame for the view `t`, stretched if the zoom has moved on. */
export function drawPicture(ctx: CanvasRenderingContext2D, picture: Picture, t: Transform, dpr: number) {
    const k = t.scale / picture.scale
    const dx = (picture.left - dpr * picture.x) * k + dpr * t.x
    const dy = (picture.top - dpr * picture.y) * k + dpr * t.y
    ctx.drawImage(picture.canvas, dx, dy, picture.width * k, picture.height * k)
}

/** Whether a picture covers this view exactly: same zoom, whole pixels, nothing missing. */
export function pictureFits(picture: Picture | null, t: Transform, view: DeviceRect, dpr: number) {
    if (!picture || picture.scale !== t.scale) return false
    const shiftX = dpr * (t.x - picture.x)
    const shiftY = dpr * (t.y - picture.y)
    if (Math.abs(shiftX - Math.round(shiftX)) > 1e-6 || Math.abs(shiftY - Math.round(shiftY)) > 1e-6) return false
    // The part of the view the map covers must lie inside the picture.
    const needed = view
    const left = picture.left + Math.round(shiftX)
    const top = picture.top + Math.round(shiftY)
    return (
        needed.left >= left &&
        needed.top >= top &&
        needed.left + needed.width <= left + picture.width &&
        needed.top + needed.height <= top + picture.height
    )
}
