import { MapModel } from '../../mapgen/generate'
import { SHALLOW_WATER_COLOR, SHORE_COLOR_V2, WATER_COLOR_V2 } from '../../mapgen/colors'
import { TerrainImage } from '../../mapgen/terrainImage'
import { RenderOptions } from '../../mapgen/renderOptions'
import { MapLayers } from '../../mapgen/layers'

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

/** A picture from the worker, placed on the map: its corner and size in map units. */
export type TerrainPicture = { image: HTMLCanvasElement; x: number; y: number; width: number; height: number }

type Point = readonly [number, number] | number[]

export type Scene = {
    /** The land and sea, blended smooth over the cells (and lit, on version 2 maps). */
    terrain: TerrainPicture | null
    /** Which of its pixels are land, to cut the washes to the same shore. */
    landMask: TerrainPicture | null
    /** A sharper picture of part of the map, painted for a close view; drawn over the whole one. */
    detail?: { terrain: TerrainPicture; landMask: TerrainPicture }
    /** A hex grid over the map, if asked for. */
    hexGrid: Path2D | null
    /** Version 2: tufts of reed on marsh. */
    marsh: Path2D | null
    /** Translucent colour washes: cultures first, then kingdoms over them. */
    washes: { alpha: number; fills: [color: string, path: Path2D][] }[]
    cellBorders: Path2D | null
    coast: Path2D | null
    /** River segments, grouped by width in screen pixels. */
    rivers: [width: number, path: Path2D][]
    riverColor: string
    /** Version 2: river banks, in the coast's colour, so rivers read as the sea reaching inland. */
    riverBank: string | null
    coastStyle: { color: string; width: number }
    roads: Path2D | null
    cultureBorders: Path2D | null
    regionBorders: Path2D | null
    kingdomBorders: Path2D | null
}

/** Rivers get wider with flux; widths are screen pixels, so they don't grow with zoom. */
export function riverWidth(flux: number): number {
    return Math.min(6, Math.max(0.6, Math.sqrt(flux) * 0.25))
}

/** Version 2 rivers: widths are flow over the river threshold, so they taper from 1 at the source. */
/** Each river bank's width, in screen pixels, about half the coast's line. */
const BANK = 0.6

export function riverWidthV2(flow: number): number {
    return Math.min(4.5, 1 + 0.6 * Math.log2(Math.max(1, flow)))
}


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

/** The worker's pixels as canvases, placed on the map: the picture, and the land alone as a mask. */
export function terrainPictures(image: TerrainImage): { terrain: TerrainPicture; landMask: TerrainPicture } | null {
    const make = (fill: (data: Uint8ClampedArray) => void) => {
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const ctx = canvas.getContext('2d')
        if (!ctx) return null
        const data = ctx.createImageData(image.width, image.height)
        fill(data.data)
        ctx.putImageData(data, 0, 0)
        return canvas
    }
    const picture = make((data) => data.set(image.pixels))
    const mask = make((data) => {
        for (let i = 0; i < image.land.length; i++) data[i * 4 + 3] = image.land[i] ? 255 : 0
    })
    if (!picture || !mask) return null
    const place = { x: image.x, y: image.y, width: image.width * image.scale, height: image.height * image.scale }
    return { terrain: { image: picture, ...place }, landMask: { image: mask, ...place } }
}

/** Pointy-topped hexes of this radius, in map units. */
const HEX_RADIUS = 18

function hexGridPath(width: number, height: number) {
    const r = HEX_RADIUS
    const dx = Math.sqrt(3) * r
    const dy = 1.5 * r
    const corners = [0, 1, 2, 3, 4, 5].map((k) => {
        const angle = (Math.PI / 3) * k + Math.PI / 6
        return [r * Math.cos(angle), r * Math.sin(angle)]
    })
    let d = ''
    for (let row = 0, y = 0; y < height + r; row++, y += dy) {
        for (let x = row % 2 ? dx / 2 : 0; x < width + dx; x += dx) {
            d += `M${x + corners[0][0]} ${y + corners[0][1]}`
            for (let k = 1; k < 6; k++) d += `L${x + corners[k][0]} ${y + corners[k][1]}`
            d += 'Z'
        }
    }
    return new Path2D(d)
}

/*
 * The cells are drawn only through what they make: the smooth terrain picture
 * and shore (see terrainImage.ts). Their own outlines show only with the
 * Cell borders layer; washes still follow them, cut to the shore.
 */
export function buildScene(model: MapModel, options: RenderOptions, layers: MapLayers): Scene {
    const { graph } = model
    const { lakeCells, climate, regions, politics } = layers
    const v2 = model.terrain && 'band' in climate ? climate : null

    const cultureWash = grouped<string>()
    const kingdomWash = grouped<string>()
    const cellBorders: string[] = []

    for (let i = 0; i < graph.cellCount; i++) {
        const poly = graph.polygons[i]
        if (!poly || poly.length < 3) continue
        const d = polygonData(poly)
        if (options.showRegions && regions.owner[i] !== -1) cultureWash.add(regions.regions[regions.owner[i]].color, d)
        if (options.showStates && politics.owner[i] !== -1)
            kingdomWash.add(politics.byId.get(politics.owner[i])?.color ?? '#888', d)
        if (options.showCellBorders) cellBorders.push(d)
    }

    const rivers = grouped<number>()
    if (options.showRivers) {
        for (const river of layers.rivers) {
            for (let p = 0; p < river.points.length - 1; p++) {
                const flow = (river.widths[p] + river.widths[p + 1]) / 2
                const width = v2 ? riverWidthV2(flow) : riverWidth(flow)
                rivers.add(width, lineData([river.points[p], river.points[p + 1]]))
            }
        }
    }

    // Short reed strokes across each marsh cell.
    let marsh: Path2D | null = null
    if (v2 && options.showBiomes) {
        let d = ''
        for (let i = 0; i < graph.cellCount; i++) {
            if (!v2.marsh[i] || (options.showLakes && lakeCells.has(i))) continue
            const [x, y] = graph.points[i]
            d += `M${x - 3} ${y - 2}L${x + 1} ${y - 2}M${x - 1} ${y + 1.5}L${x + 3.5} ${y + 1.5}M${x - 4.5} ${y + 4}L${x - 1.5} ${y + 4}`
        }
        if (d) marsh = new Path2D(d)
    }

    const pictures = terrainPictures(layers.terrainImage)

    return {
        terrain: pictures?.terrain ?? null,
        landMask: pictures?.landMask ?? null,
        hexGrid: options.showHexGrid ? hexGridPath(graph.width, graph.height) : null,
        marsh,
        riverColor: v2 ? WATER_COLOR_V2 : SHALLOW_WATER_COLOR,
        riverBank: v2 ? SHORE_COLOR_V2 : null,
        coastStyle: v2 ? { color: SHORE_COLOR_V2, width: 1.2 } : { color: '#12324a', width: 2 },
        washes: [
            { alpha: 0.22, fills: cultureWash.list() },
            { alpha: 0.2, fills: kingdomWash.list() },
        ],
        cellBorders: options.showCellBorders ? new Path2D(cellBorders.join('')) : null,
        coast: options.showCoastline ? linesPath(layers.shore) : null,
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
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    if (scene.terrain) drawTerrain(ctx, scene.terrain)
    if (scene.detail) drawTerrain(ctx, scene.detail.terrain)
    if (scene.marsh) {
        ctx.strokeStyle = 'rgba(62, 88, 70, 0.75)'
        ctx.lineWidth = 0.7 / scale
        ctx.lineCap = 'round'
        ctx.stroke(scene.marsh)
    }
    if (scene.washes.some((w) => w.fills.length > 0))
        paintOnLand(ctx, scene, (l) => {
            for (const wash of scene.washes) {
                l.globalAlpha = wash.alpha
                for (const [color, path] of wash.fills) {
                    l.fillStyle = color
                    l.fill(path)
                }
            }
            l.globalAlpha = 1
        })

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
    // Rivers are drawn in two strokes. First their banks, in the coast's
    // colour and cut to the land, since a river runs on to its mouth cell's
    // middle, past the shore. Then the coast, and last the water itself,
    // uncut: it opens the coastline at the mouth and runs on into sea of
    // the same colour, so river and sea read as one water.
    const bank = scene.riverBank
    if (bank && scene.rivers.length)
        paintOnLand(ctx, scene, (l) => {
            l.lineJoin = 'round'
            l.lineCap = 'round'
            l.strokeStyle = bank
            for (const [width, path] of scene.rivers) {
                l.lineWidth = (width + 2 * BANK) / scale
                l.stroke(path)
            }
        })

    if (scene.coast) {
        ctx.strokeStyle = scene.coastStyle.color
        ctx.lineWidth = scene.coastStyle.width / scale
        ctx.stroke(scene.coast)
    }

    ctx.strokeStyle = scene.riverColor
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

    if (scene.hexGrid) {
        ctx.strokeStyle = 'rgba(25, 22, 18, 0.22)'
        ctx.lineWidth = 0.7 / scale
        ctx.lineJoin = 'miter'
        ctx.stroke(scene.hexGrid)
    }
}

function drawTerrain(ctx: CanvasRenderingContext2D, picture: TerrainPicture) {
    ctx.drawImage(picture.image, picture.x, picture.y, picture.width, picture.height)
}

/**
 * Draws on a layer of its own, then keeps only what lies on land, as the
 * land picture's shore draws it. Culture and kingdom colours fill whole
 * cells and rivers run on into the sea; cut like this, both stop at the
 * smooth coast rather than the cells' zigzag.
 */
function paintOnLand(ctx: CanvasRenderingContext2D, scene: Scene, draw: (layer: CanvasRenderingContext2D) => void) {
    const layer = document.createElement('canvas')
    layer.width = ctx.canvas.width
    layer.height = ctx.canvas.height
    const l = layer.getContext('2d')
    if (!l) return
    l.setTransform(ctx.getTransform())
    draw(l)
    if (scene.landMask) {
        // One mask: the whole map's, with the sharp patch's over it where there is one.
        const mask = document.createElement('canvas')
        mask.width = layer.width
        mask.height = layer.height
        const m = mask.getContext('2d')
        if (m) {
            m.setTransform(ctx.getTransform())
            m.imageSmoothingEnabled = true
            drawTerrain(m, scene.landMask)
            const detail = scene.detail?.landMask
            if (detail) {
                m.clearRect(detail.x, detail.y, detail.width, detail.height)
                drawTerrain(m, detail)
            }
            l.globalCompositeOperation = 'destination-in'
            l.setTransform(1, 0, 0, 1, 0, 0)
            l.drawImage(mask, 0, 0)
        }
    }
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(layer, 0, 0)
    ctx.restore()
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
