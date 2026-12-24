import React, { useEffect, useMemo, useRef, useState } from 'react'
import styled, { keyframes } from 'styled-components'
import { LoaderCircle, Minus, Plus } from 'lucide-react'
import { Pad } from '../deck/Deck'
import { MapModel } from '../../mapgen/generate'
import { BIOME_LABELS } from '../../mapgen/climate'
import { Settlement, SettlementTier } from '../../mapgen/settlements'
import { PointOfInterest, POI_GLYPHS, POI_LABELS, POI_FLAVOR } from '../../mapgen/pointsOfInterest'
import { resolveNamingStyle } from '../../mapgen/naming'
import { RenderOptions } from '../../mapgen/renderOptions'
import { MapLayers } from '../../mapgen/layers'
import { outline } from '../../mapgen/politics'
import type { NamingStyle } from '../../mapgen/naming'
import { KeyedLink } from '../keys/KeyedLink'
import { KeyedEntry } from '../keys/keys'
import { Button } from '../Button'
import {
    buildScene,
    drawPicture,
    intersect,
    mapRect,
    paintPicture,
    Picture,
    pictureFits,
    Scene,
    terrainPictures,
    Transform,
} from './mapScene'
import type { GeneratedMap } from '../../mapgen/useGeneratedMap'

/** A settlement as the naming panel needs it. */
export type PlaceToName = { cell: number; tier: SettlementTier; name: string; style: NamingStyle }

/**
 * Places named in the library, by settlement: `${cell}:${generated name}`.
 * The generated name is part of the key so a name only sticks to the same
 * settlement on the same map, not to whatever lands on that cell after the
 * seed or the dials change.
 */
export type PlaceNames = Map<string, KeyedEntry>

export const placeKey = (cell: number, generatedName: string) => `${cell}:${generatedName}`

// Three visibly distinct marker sizes — a handful of prominent cities, a
// mid band of towns, and villages small and faint enough not to clutter the
// map even though there are the most of them.
const SETTLEMENT_MARKER_STYLE: Record<
    SettlementTier,
    { radius: number; markerLineWidth: number; font: string; labelOpacity: number }
> = {
    city: { radius: 6, markerLineWidth: 1.5, font: 'bold 14px sans-serif', labelOpacity: 1 },
    town: { radius: 3.5, markerLineWidth: 1.2, font: '11px sans-serif', labelOpacity: 0.9 },
    village: { radius: 2, markerLineWidth: 1, font: '9px sans-serif', labelOpacity: 0.75 },
}

// Fixed halo radius POIs are drawn with (see the draw effect below) — kept
// here too since hit-testing needs the same number.
const POI_MARKER_RADIUS = 9

// A little extra tolerance beyond a marker's own radius, so small village/POI
// dots are still easy to click precisely.
const CLICK_TOLERANCE = 4

// A click that moved less than this many screen pixels between pointerdown
// and pointerup counts as a click; anything more was a drag-to-pan.
const CLICK_MOVE_THRESHOLD = 5
// How far the view can zoom, as screen pixels per map unit.
const clampScale = (scale: number) => Math.min(8, Math.max(0.2, scale))
// Two taps closer than this, in time and in screen pixels, zoom in.
const DOUBLE_TAP_MS = 300
const DOUBLE_TAP_DISTANCE = 30

// The info card's content is a plain snapshot resolved at click time, not a
// live reference — simpler than keeping a floating card in sync with
// whichever settlement/POI it points to across regenerations.
interface MarkerInfo {
    title: string
    subtitle: string
    lines: string[]
    /** Set for settlements, which can be named. */
    place?: PlaceToName
}

// A tiny deterministic hash (not the map's seeded RNG — this is a display-only
// flavor number, not part of generation) so a settlement's population estimate
// stays stable across re-renders instead of jittering on every redraw.
function pseudoRandomFromCell(cell: number): number {
    const x = Math.sin(cell * 12.9898) * 43758.5453
    return x - Math.floor(x)
}

const POPULATION_RANGE: Record<SettlementTier, [number, number]> = {
    city: [5000, 30000],
    town: [800, 5000],
    village: [50, 800],
}

function estimatePopulation(cell: number, tier: SettlementTier): number {
    const [min, max] = POPULATION_RANGE[tier]
    const t = pseudoRandomFromCell(cell)
    return Math.round((min + t * (max - min)) / 10) * 10
}

function capitalize(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1)
}

// Cell count can run into the thousands, and will only grow once rivers,
// coastlines and labels stack on top — one <Polygon> React component per
// cell (the previous react-leaflet approach) doesn't scale. This draws every
// cell in a single canvas pass instead, with pan/zoom handled manually via a
// plain translate/scale transform.
const StyledCanvas = styled.canvas`
    width: 100%;
    height: 100%;
    display: block;
    cursor: grab;
    touch-action: none;

    &:active {
        cursor: grabbing;
    }
`

const Container = styled.div`
    width: 100%;
    height: 100%;
    overflow: hidden;
    position: relative;
`

const InfoPanel = styled.div`
    position: absolute;
    /* The page can move the card below its own controls */
    top: var(--map-card-top, 16px);
    right: 16px;
    width: 260px;
    max-width: calc(100% - 32px);
    max-height: calc(100% - var(--map-card-top, 16px) - 16px);
    overflow-y: auto;
    background: var(--panel-bg-color);
    border-radius: var(--panel-border-radius);
    box-shadow: var(--tm-shadow-popover);
    padding: 14px 16px;
    z-index: 5;
`

const InfoPanelHeader = styled.div`
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
`

const InfoPanelTitle = styled.h3`
    margin: 0;
    font-size: 1.1rem;
`

const InfoPanelSubtitle = styled.p`
    margin: 2px 0 10px;
    font-size: 0.85rem;
    font-style: italic;
    opacity: 0.7;
`

const InfoPanelCloseButton = styled.button`
    flex-shrink: 0;
    background: none;
    border: none;
    cursor: pointer;
    font-size: 1rem;
    line-height: 1;
    opacity: 0.6;
    padding: 2px 4px;

    &:hover {
        opacity: 1;
    }
`

const InfoPanelLine = styled.p`
    margin: 4px 0;
    font-size: 0.85rem;
`

const InfoPanelPlace = styled.div`
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--tm-space-sm);
    margin-top: var(--tm-space-md);
    padding-top: var(--tm-space-md);
    border-top: 1px solid var(--tm-hairline);

    p {
        margin: 0;
        font-size: 0.85rem;
        color: var(--tm-ink-muted);
    }
`

// Clamps one axis of the pan offset so the map's content rectangle always
// covers the viewport when it's bigger than the viewport (no blank margin
// past either edge), or sits centered when it's smaller (nowhere useful to
// pan once the whole map already fits on screen).
function clampAxis(pos: number, contentSize: number, viewportSize: number): number {
    if (contentSize <= viewportSize) return (viewportSize - contentSize) / 2
    return Math.min(0, Math.max(viewportSize - contentSize, pos))
}

function clampTransform(
    t: Transform,
    viewportWidth: number,
    viewportHeight: number,
    mapWidth: number,
    mapHeight: number
): Transform {
    return {
        scale: t.scale,
        x: clampAxis(t.x, mapWidth * t.scale, viewportWidth),
        y: clampAxis(t.y, mapHeight * t.scale, viewportHeight),
    }
}

/** A kingdom or region picked on the map, drawn with an outline. */
export type MapHighlight = { kind: 'kingdom' | 'province' | 'culture'; id: number }

type MapCanvasProps = {
    /** Paints part of the map sharper, for a close view (from useGeneratedMap). */
    paintTile?: GeneratedMap['paintTile']
    model: MapModel
    renderOptions: RenderOptions
    /** From the page's useGeneratedMap, so the page and the canvas share one set of kingdoms. */
    layers: MapLayers
    /** Kept kingdoms' names from the library, by kingdom id. */
    kingdomNames?: Map<number, string>
    highlight?: MapHighlight | null
    /** A click on the map that hit no marker, with the cell under it. */
    onPickArea?: (cell: number | null) => void
    /** The page has a card of its own open, so the settlement card stays shut. */
    suppressCard?: boolean
    places?: PlaceNames
    /** Opens the naming panel; left out when naming isn't possible (signed out). */
    onNamePlace?: (place: PlaceToName) => void
    /** Shown in a settlement's card when onNamePlace is left out. */
    namingHint?: string
    /** Shows + and − zoom buttons in the bottom right corner. */
    zoomButtons?: boolean
    /** Told how many settlements are drawn and how many have a library name. */
    onSettlementCount?: (count: { total: number; named: number }) => void
    /** A new map is being made; this one stays up until it's ready. */
    generating?: boolean
}

const fadeIn = keyframes`
    to {
        opacity: 1;
    }
`

const spin = keyframes`
    to {
        transform: rotate(360deg);
    }
`

// Shown only if making the map takes a moment, so quick changes don't flash it.
const Generating = styled.div`
    position: absolute;
    left: 50%;
    bottom: 16px;
    z-index: 3;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 14px;
    border-radius: 999px;
    background: var(--tm-deck-display);
    box-shadow: 0 0 0 1px var(--tm-deck-display-edge);
    font-size: 14px;
    color: var(--tm-on-plum-muted);
    pointer-events: none;
    opacity: 0;
    animation: ${fadeIn} 150ms ease-out 250ms forwards;

    svg {
        animation: ${spin} 900ms linear infinite;
    }

    @media (prefers-reduced-motion: reduce) {
        svg {
            animation: none;
        }
    }
`

const ZoomButtons = styled.div`
    position: absolute;
    right: 16px;
    bottom: 16px;
    z-index: 3;
    display: flex;
    flex-direction: column;
    gap: 8px;
`

const ZoomButton = styled(Pad)`
    width: 44px;
    padding: 0;
    display: grid;
    place-items: center;
`

export const MapCanvas = ({
    model,
    renderOptions,
    layers,
    kingdomNames,
    highlight,
    onPickArea,
    suppressCard = false,
    places,
    onNamePlace,
    namingHint,
    zoomButtons = false,
    onSettlementCount,
    generating = false,
    paintTile,
}: MapCanvasProps) => {
    const containerRef = useRef<HTMLDivElement>(null)
    const canvasRef = useRef<HTMLCanvasElement>(null)
    // The view lives in a ref, not state: panning and zooming repaint the
    // canvas on the next animation frame without re-rendering React.
    const transformRef = useRef<Transform>({ x: 0, y: 0, scale: 1 })
    const viewSize = useRef({ width: 0, height: 0, dpr: 1 })
    const dragOrigin = useRef<{ x: number; y: number } | null>(null)
    const pointerDownScreen = useRef<{ x: number; y: number } | null>(null)
    const [selected, setSelected] = useState<MarkerInfo | null>(null)

    // Derived purely from the model + a cosmetic smoothing amount — never
    // triggers a terrain regeneration, only a redraw.
    const { coastline } = layers

    const { riverCells, climate, regions, states, settlements, pointsOfInterest, provinces, politics } = layers

    const kingdomName = (id: number) => kingdomNames?.get(id) ?? politics.byId.get(id)?.name ?? 'Unclaimed'

    // The picked kingdom's or region's outline.
    const highlightPaths = useMemo(() => {
        if (!highlight) return []
        const owner =
            highlight.kind === 'kingdom'
                ? politics.owner
                : highlight.kind === 'province'
                ? provinces.owner
                : regions.owner
        return outline(model.graph, (cell) => owner[cell] === highlight.id)
    }, [highlight, politics, provinces, regions, model])

    // What a settlement is called on the map: its library name, if it has one.
    const placeEntry = (settlement: Settlement) => places?.get(placeKey(settlement.cell, settlement.name))

    useEffect(() => {
        onSettlementCount?.({
            total: settlements.length,
            named: settlements.filter((s) => places?.has(placeKey(s.cell, s.name))).length,
        })
    }, [settlements, places, onSettlementCount])
    const shownName = (settlement: Settlement) => placeEntry(settlement)?.name ?? settlement.name

    // A card describes one settlement; new land or new people may have moved it.
    useEffect(() => setSelected(null), [model, renderOptions.peopleSeed])
    useEffect(() => {
        if (suppressCard) setSelected(null)
    }, [suppressCard])

    // Whether the view is still the fitted one: until someone pans or zooms,
    // a resize (the settings bar going away, say) fits the map again.
    const fitted = useRef(true)

    // The map-space drawing as a few batched paths, rebuilt only when what's
    // drawn changes, never for a pan or zoom.
    const scene = useMemo(
        () => buildScene(model, renderOptions, layers),
        [
            model,
            coastline,
            layers.rivers,
            layers.lakeCells,
            layers.roads,
            layers.climate,
            layers.terrainImage,
            layers.shore,
            layers.regions,
            layers.politics,
            layers.provinces,
            renderOptions.showCellBorders,
            renderOptions.showHexGrid,
            renderOptions.showCoastline,
            renderOptions.showRivers,
            renderOptions.showLakes,
            renderOptions.showRoads,
            renderOptions.showBiomes,
            renderOptions.showRegions,
            renderOptions.showStates,
            renderOptions.showProvinces,
        ]
    )

    // Where each culture's, kingdom's and region's label goes: the middle of its cells.
    const labelSpots = useMemo(() => {
        const { graph } = model
        const middles = (owner: Int32Array) => {
            const sums = new Map<number, { x: number; y: number; count: number }>()
            for (let i = 0; i < graph.cellCount; i++) {
                const poly = graph.polygons[i]
                if (!poly || poly.length < 3 || owner[i] === -1) continue
                const sum = sums.get(owner[i]) ?? { x: 0, y: 0, count: 0 }
                sum.x += graph.points[i][0]
                sum.y += graph.points[i][1]
                sum.count += 1
                sums.set(owner[i], sum)
            }
            return new Map([...sums].map(([id, sum]) => [id, { x: sum.x / sum.count, y: sum.y / sum.count }]))
        }
        return {
            cultures: middles(regions.owner),
            kingdoms: middles(politics.owner),
            regions: middles(provinces.owner),
        }
    }, [model, regions, politics, provinces])

    const highlightPath = useMemo(() => {
        if (highlightPaths.length === 0) return null
        const path = new Path2D()
        for (const line of highlightPaths) {
            if (line.length < 2) continue
            path.moveTo(line[0][0], line[0][1])
            for (let p = 1; p < line.length; p++) path.lineTo(line[p][0], line[p][1])
        }
        return path
    }, [highlightPaths])

    // Cached pictures of the scene: the whole map as fitted, and a sharp one
    // of the view (plus a margin) once a pan or zoom settles.
    const wholeMap = useRef<Picture | null>(null)
    const viewPicture = useRef<Picture | null>(null)
    const latest = useRef({ model, scene, paintTile })
    latest.current = { model, scene, paintTile }

    // Close up, the land is painted again for the view, sharp, in the worker:
    // the scene's own picture has one pixel per map unit.
    const detail = useRef<{ scene: Scene; scale: number; part: NonNullable<Scene['detail']> } | null>(null)
    const withDetail = (sc: Scene): Scene =>
        detail.current && detail.current.scene === sc ? { ...sc, detail: detail.current.part } : sc

    const askForDetail = () => {
        const { width, height, dpr } = viewSize.current
        const { model: m, scene: sc, paintTile: paint } = latest.current
        const t = transformRef.current
        if (!paint || !width || !height) return
        const pixelsPerUnit = t.scale * dpr
        // Up to a little past one pixel per unit, the whole-map picture is sharp enough.
        if (pixelsPerUnit <= 1.3) return
        const { width: mapWidth, height: mapHeight } = m.graph
        const view = { x: -t.x / t.scale, y: -t.y / t.scale, width: width / t.scale, height: height / t.scale }
        const have = detail.current
        if (
            have &&
            have.scene === sc &&
            have.scale <= (1 / pixelsPerUnit) * 1.05 &&
            have.part.terrain.x <= Math.max(0, view.x) &&
            have.part.terrain.y <= Math.max(0, view.y) &&
            have.part.terrain.x + have.part.terrain.width >= Math.min(mapWidth, view.x + view.width) &&
            have.part.terrain.y + have.part.terrain.height >= Math.min(mapHeight, view.y + view.height)
        )
            return
        // The view and a margin, on the map, at most about 8 million pixels.
        const x0 = Math.max(0, view.x - view.width / 8)
        const y0 = Math.max(0, view.y - view.height / 8)
        const x1 = Math.min(mapWidth, view.x + (view.width * 9) / 8)
        const y1 = Math.min(mapHeight, view.y + (view.height * 9) / 8)
        let scale = 1 / pixelsPerUnit
        scale = Math.max(scale, Math.sqrt(((x1 - x0) * (y1 - y0)) / 8e6))
        const region = {
            x: Math.floor(x0 / scale) * scale,
            y: Math.floor(y0 / scale) * scale,
            width: Math.ceil((x1 - x0) / scale) + 1,
            height: Math.ceil((y1 - y0) / scale) + 1,
            scale,
        }
        void paint(region).then((image) => {
            if (!image || latest.current.scene !== sc) return
            const part = terrainPictures(image)
            if (!part) return
            detail.current = { scene: sc, scale: image.scale, part }
            viewPicture.current = null
            paintView()
            schedulePaint()
        })
    }

    const fitFor = (width: number, height: number): Transform => {
        const { graph } = latest.current.model
        const scale = Math.min(width / graph.width, height / graph.height) * 0.95
        return { scale, x: (width - graph.width * scale) / 2, y: (height - graph.height * scale) / 2 }
    }
    const clampToView = (t: Transform) => {
        const { graph } = latest.current.model
        return clampTransform(t, viewSize.current.width, viewSize.current.height, graph.width, graph.height)
    }

    const paintWholeMap = () => {
        const { width, height, dpr } = viewSize.current
        if (!width || !height) return
        const { model: m, scene: sc } = latest.current
        const fit = fitFor(width, height)
        wholeMap.current = paintPicture(
            sc,
            fit,
            mapRect(fit, m.graph.width, m.graph.height, dpr),
            dpr,
            wholeMap.current
        )
    }

    const paintView = () => {
        const { width, height, dpr } = viewSize.current
        const { model: m } = latest.current
        const sc = withDetail(latest.current.scene)
        const t = transformRef.current
        const screen = { left: 0, top: 0, width: Math.floor(width * dpr), height: Math.floor(height * dpr) }
        const onMap = mapRect(t, m.graph.width, m.graph.height, dpr)
        const needed = intersect(screen, onMap)
        if (!needed || pictureFits(wholeMap.current, t, needed, dpr)) {
            viewPicture.current = null
            return
        }
        if (pictureFits(viewPicture.current, t, needed, dpr)) return
        // A margin around the view, so a short pan stays sharp.
        const mx = Math.round(screen.width / 4)
        const my = Math.round(screen.height / 4)
        const area = intersect(
            { left: -mx, top: -my, width: screen.width + 2 * mx, height: screen.height + 2 * my },
            onMap
        )
        viewPicture.current = area ? paintPicture(sc, t, area, dpr, viewPicture.current) : null
    }

    // Frames are drawn on the next animation frame, at most one per frame.
    const frame = useRef(0)
    const paintFrameRef = useRef<() => void>(() => undefined)
    const schedulePaint = () => {
        if (frame.current) return
        frame.current = requestAnimationFrame(() => {
            frame.current = 0
            paintFrameRef.current()
        })
    }

    // When a pan or zoom stops for a moment, the view is drawn again sharp.
    const settleTimer = useRef<number | undefined>(undefined)
    const setView = (next: Transform) => {
        fitted.current = false
        transformRef.current = clampToView(next)
        schedulePaint()
        window.clearTimeout(settleTimer.current)
        settleTimer.current = window.setTimeout(() => {
            paintView()
            schedulePaint()
            askForDetail()
        }, 150)
    }

    // The canvas is sized here only, never while drawing.
    useEffect(() => {
        const canvas = canvasRef.current
        const container = containerRef.current
        if (!canvas || !container) return
        const resize = () => {
            const dpr = window.devicePixelRatio || 1
            const width = container.clientWidth
            const height = container.clientHeight
            viewSize.current = { width, height, dpr }
            canvas.width = Math.floor(width * dpr)
            canvas.height = Math.floor(height * dpr)
            // A resize can leave a pan showing blank space past the map's
            // edge, so it's clamped; a fitted view is fitted again.
            transformRef.current = fitted.current ? fitFor(width, height) : clampToView(transformRef.current)
            paintWholeMap()
            paintView()
            askForDetail()
            // Resizing cleared the canvas, so draw now rather than next frame.
            paintFrameRef.current()
        }
        resize()
        const observer = new ResizeObserver(resize)
        observer.observe(container)
        return () => {
            observer.disconnect()
            cancelAnimationFrame(frame.current)
            frame.current = 0
            window.clearTimeout(settleTimer.current)
        }
    }, [])

    // Fit the newly generated map into view whenever the model changes.
    useEffect(() => {
        const { width, height } = viewSize.current
        fitted.current = true
        if (width && height) transformRef.current = fitFor(width, height)
    }, [model])

    // New data: draw the pictures again.
    useEffect(() => {
        paintWholeMap()
        viewPicture.current = null
        detail.current = null
        paintView()
        schedulePaint()
        askForDetail()
    }, [scene])

    // Labels, markers and the outline follow every render.
    useEffect(() => schedulePaint())

    // The info card is a snapshot, not a live reference — close it whenever
    // the underlying settlement/POI data could have shifted out from under
    // it (a new map, or a dial that repositions/renames everything), rather
    // than risk it showing stale info for a marker that moved or vanished.
    useEffect(() => {
        setSelected(null)
    }, [model, settlements, pointsOfInterest])

    paintFrameRef.current = () => {
        const canvas = canvasRef.current
        const ctx = canvas?.getContext('2d')
        if (!canvas || !ctx) return
        const { dpr } = viewSize.current
        const transform = transformRef.current

        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.globalAlpha = 1
        ctx.setLineDash([])
        ctx.fillStyle = '#0d2740'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        if (wholeMap.current) drawPicture(ctx, wholeMap.current, transform, dpr)
        if (viewPicture.current) drawPicture(ctx, viewPicture.current, transform, dpr)

        // The picked kingdom or region: ember, over everything else.
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        if (highlightPath) {
            ctx.setTransform(dpr * transform.scale, 0, 0, dpr * transform.scale, dpr * transform.x, dpr * transform.y)
            ctx.strokeStyle = '#ffc35c'
            ctx.lineWidth = 3.5 / transform.scale
            ctx.stroke(highlightPath)
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        // Drawn in screen space, not the scaled/translated map space above —
        // markers stay a fixed size and labels stay legible at any zoom
        // level instead of shrinking to nothing or ballooning with it.
        if (renderOptions.showRegions) {
            ctx.font = 'italic 15px serif'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            for (const region of regions.regions) {
                const c = labelSpots.cultures.get(region.id)
                if (!c) continue
                const screenX = c.x * transform.scale + transform.x
                const screenY = c.y * transform.scale + transform.y
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
                ctx.lineWidth = 3
                const label = politics.cultures[region.id]?.name ?? region.name
                ctx.strokeText(label, screenX, screenY)
                ctx.fillStyle = 'rgba(35, 30, 20, 0.85)'
                ctx.fillText(label, screenX, screenY)
            }
            ctx.textAlign = 'start'
        }

        if (renderOptions.showProvinces) {
            ctx.font = '600 11px sans-serif'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            for (const province of provinces.provinces) {
                const c = labelSpots.regions.get(province.id)
                if (!c) continue
                const screenX = c.x * transform.scale + transform.x
                const screenY = c.y * transform.scale + transform.y + (renderOptions.showStates ? 16 : 0)
                const label = province.name.toUpperCase()
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)'
                ctx.lineWidth = 3
                ctx.strokeText(label, screenX, screenY)
                ctx.fillStyle = 'rgba(30, 25, 20, 0.85)'
                ctx.fillText(label, screenX, screenY)
            }
            ctx.textAlign = 'start'
        }

        if (renderOptions.showStates) {
            ctx.font = 'bold 16px serif'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            for (const kingdom of politics.kingdoms) {
                const c = labelSpots.kingdoms.get(kingdom.id)
                if (!c) continue
                const screenX = c.x * transform.scale + transform.x
                const screenY = c.y * transform.scale + transform.y
                const label = kingdomName(kingdom.id).toUpperCase()
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
                ctx.lineWidth = 3.5
                ctx.strokeText(label, screenX, screenY)
                ctx.fillStyle = 'rgba(10, 10, 10, 0.9)'
                ctx.fillText(label, screenX, screenY)
            }
            ctx.textAlign = 'start'
        }

        if (renderOptions.showPois) {
            ctx.textBaseline = 'middle'
            for (const poi of pointsOfInterest) {
                const screenX = poi.x * transform.scale + transform.x
                const screenY = poi.y * transform.scale + transform.y

                // A soft halo behind the glyph keeps it legible over any
                // terrain color, without needing per-biome contrast logic.
                ctx.beginPath()
                ctx.arc(screenX, screenY, POI_MARKER_RADIUS, 0, Math.PI * 2)
                ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
                ctx.fill()

                ctx.font = '15px sans-serif'
                ctx.textAlign = 'center'
                ctx.fillText(POI_GLYPHS[poi.type], screenX, screenY)
                ctx.textAlign = 'start'

                ctx.font = 'italic 10px sans-serif'
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
                ctx.lineWidth = 3
                ctx.strokeText(poi.name, screenX + 10, screenY)
                ctx.fillStyle = '#2b2416'
                ctx.fillText(poi.name, screenX + 10, screenY)
            }
        }

        if (renderOptions.showSettlements) {
            for (const settlement of settlements) {
                const screenX = settlement.x * transform.scale + transform.x
                const screenY = settlement.y * transform.scale + transform.y
                const style = SETTLEMENT_MARKER_STYLE[settlement.tier]

                ctx.beginPath()
                ctx.arc(screenX, screenY, style.radius, 0, Math.PI * 2)
                ctx.fillStyle = '#2b2b2b'
                ctx.fill()
                ctx.strokeStyle = '#f5f0e0'
                ctx.lineWidth = style.markerLineWidth
                ctx.stroke()

                ctx.font = style.font
                ctx.textBaseline = 'middle'
                ctx.lineJoin = 'round'
                ctx.globalAlpha = style.labelOpacity
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
                ctx.lineWidth = 3
                const label = shownName(settlement)
                ctx.strokeText(label, screenX + style.radius + 4, screenY)
                ctx.fillStyle = '#1b1b1b'
                ctx.fillText(label, screenX + style.radius + 4, screenY)
                ctx.globalAlpha = 1
            }
        }
    }

    // The + and − buttons zoom around the middle of the view.
    const zoomAround = (cx: number, cy: number, factor: number) => {
        const t = transformRef.current
        const newScale = clampScale(t.scale * factor)
        // Keep whatever map point is under the cursor fixed on screen as the
        // scale changes, so the view zooms toward where you're pointing.
        const mapX = (cx - t.x) / t.scale
        const mapY = (cy - t.y) / t.scale
        setView({ scale: newScale, x: cx - mapX * newScale, y: cy - mapY * newScale })
    }
    const zoomBy = (factor: number) => zoomAround(viewSize.current.width / 2, viewSize.current.height / 2, factor)

    // Listened to directly rather than through React, whose wheel listener
    // is passive: the map's wheel and pinch must not scroll or zoom the page.
    const zoomAroundRef = useRef(zoomAround)
    zoomAroundRef.current = zoomAround
    useEffect(() => {
        const canvas = canvasRef.current
        if (!canvas) return
        const onWheel = (e: WheelEvent) => {
            e.preventDefault()
            const rect = canvas.getBoundingClientRect()
            zoomAroundRef.current(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.1 : 0.9)
        }
        canvas.addEventListener('wheel', onWheel, { passive: false })
        return () => canvas.removeEventListener('wheel', onWheel)
    }, [])

    // Shared by both marker types' info cards: what the clicked cell itself
    // says regardless of what's standing on it — biome, which state/region
    // claims it, coastal/river access.
    const describeCell = (cell: number): string[] => {
        const { graph, heights, config } = model
        const lines: string[] = [`Biome: ${BIOME_LABELS[climate.biome[cell]]}`]

        const kingdomId = politics.owner[cell]
        lines.push(kingdomId !== -1 ? `Kingdom: ${kingdomName(kingdomId)}` : 'Kingdom: Unclaimed wilderness')

        const provinceId = provinces.owner[cell]
        if (provinceId !== -1) lines.push(`Region: ${provinces.provinces[provinceId].name}`)

        const cultureId = regions.owner[cell]
        if (cultureId !== -1) {
            const culture = politics.cultures[cultureId]
            lines.push(`Culture: ${culture?.name ?? regions.regions[cultureId].name}`)
        }

        if (graph.neighbors[cell].some((n) => heights[n] < config.seaLevel)) lines.push('On the coast')
        if (riverCells.has(cell)) lines.push('On a river')

        return lines
    }

    const styleFor = (cell: number) =>
        resolveNamingStyle(
            cell,
            states.owner,
            states.states.map((st) => st.namingStyle),
            regions.owner,
            regions.regions.map((r) => r.namingStyle)
        )

    const buildSettlementInfo = (settlement: Settlement): MarkerInfo => ({
        title: settlement.name,
        place: {
            cell: settlement.cell,
            tier: settlement.tier,
            name: settlement.name,
            style: styleFor(settlement.cell),
        },
        subtitle: `${capitalize(settlement.tier)} · population ~${estimatePopulation(
            settlement.cell,
            settlement.tier
        ).toLocaleString()}`,
        lines: describeCell(settlement.cell),
    })

    const buildPoiInfo = (poi: PointOfInterest): MarkerInfo => ({
        title: poi.name,
        subtitle: POI_LABELS[poi.type],
        lines: [POI_FLAVOR[poi.type], ...describeCell(poi.cell)],
    })

    // Every finger (or the mouse) on the map, by pointer, in canvas pixels.
    // One pans; two pinch: the view zooms around the point between them and
    // pans as that point moves.
    const pointers = useRef(new Map<number, { x: number; y: number }>())
    const pinch = useRef<{ distance: number; middle: { x: number; y: number }; transform: Transform } | null>(null)
    const lastTap = useRef<{ time: number; x: number; y: number } | null>(null)

    const canvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const rect = e.currentTarget.getBoundingClientRect()
        return { x: e.clientX - rect.left, y: e.clientY - rect.top }
    }
    const twoFingers = () => {
        const [a, b] = [...pointers.current.values()]
        return { distance: Math.hypot(a.x - b.x, a.y - b.y), middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
    }
    const startPinch = () => {
        const { distance, middle } = twoFingers()
        pinch.current = { distance: Math.max(1, distance), middle, transform: transformRef.current }
        dragOrigin.current = null
        // A pinch is never a tap.
        pointerDownScreen.current = null
        lastTap.current = null
    }
    // Back to one finger after a pinch: it pans on from where it is.
    const dragFrom = (point: { x: number; y: number }) => {
        const t = transformRef.current
        dragOrigin.current = { x: point.x - t.x, y: point.y - t.y }
    }

    const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        const point = canvasPoint(e)
        pointers.current.set(e.pointerId, point)
        if (pointers.current.size === 2) {
            startPinch()
            return
        }
        if (pointers.current.size > 2) return
        dragFrom(point)
        pointerDownScreen.current = { x: e.clientX, y: e.clientY }
    }

    const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!pointers.current.has(e.pointerId)) return
        const point = canvasPoint(e)
        pointers.current.set(e.pointerId, point)
        const start = pinch.current
        if (start && pointers.current.size >= 2) {
            const { distance, middle } = twoFingers()
            const t0 = start.transform
            const scale = clampScale(t0.scale * (distance / start.distance))
            // The map point that was between the fingers stays between them.
            const mapX = (start.middle.x - t0.x) / t0.scale
            const mapY = (start.middle.y - t0.y) / t0.scale
            setView({ scale, x: middle.x - mapX * scale, y: middle.y - mapY * scale })
            return
        }
        const origin = dragOrigin.current
        if (!origin) return
        setView({ ...transformRef.current, x: point.x - origin.x, y: point.y - origin.y })
    }

    // A finger lifted or cancelled: the gesture carries on with the ones left.
    const releasePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
        pointers.current.delete(e.pointerId)
        if (pointers.current.size >= 2) startPinch()
        else if (pinch.current) {
            pinch.current = null
            const [left] = [...pointers.current.values()]
            if (left) dragFrom(left)
        }
        if (pointers.current.size === 0) dragOrigin.current = null
    }

    const onPointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
        releasePointer(e)
        pointerDownScreen.current = null
    }

    const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
        releasePointer(e)
        if (pointers.current.size > 0) return

        const start = pointerDownScreen.current
        pointerDownScreen.current = null
        if (!start) return
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > CLICK_MOVE_THRESHOLD) return // was a drag, not a click

        const rect = e.currentTarget.getBoundingClientRect()
        const clickX = e.clientX - rect.left
        const clickY = e.clientY - rect.top

        // On a touch screen, a second tap close by zooms in there.
        if (e.pointerType === 'touch') {
            const tap = lastTap.current
            const now = e.timeStamp
            if (
                tap &&
                now - tap.time < DOUBLE_TAP_MS &&
                Math.hypot(clickX - tap.x, clickY - tap.y) < DOUBLE_TAP_DISTANCE
            ) {
                lastTap.current = null
                zoomAround(clickX, clickY, 2)
                return
            }
            lastTap.current = { time: now, x: clickX, y: clickY }
        }

        const transform = transformRef.current

        // Settlements take priority over POIs when markers overlap — they're
        // the more prominent feature at a glance. Within one category, the
        // closest marker under the click wins.
        let closest: MarkerInfo | null = null
        let closestDist = Infinity

        if (renderOptions.showSettlements) {
            for (const settlement of settlements) {
                const screenX = settlement.x * transform.scale + transform.x
                const screenY = settlement.y * transform.scale + transform.y
                const dist = Math.hypot(clickX - screenX, clickY - screenY)
                const radius = SETTLEMENT_MARKER_STYLE[settlement.tier].radius
                if (dist <= radius + CLICK_TOLERANCE && dist < closestDist) {
                    closestDist = dist
                    closest = buildSettlementInfo(settlement)
                }
            }
        }

        if (!closest && renderOptions.showPois) {
            for (const poi of pointsOfInterest) {
                const screenX = poi.x * transform.scale + transform.x
                const screenY = poi.y * transform.scale + transform.y
                const dist = Math.hypot(clickX - screenX, clickY - screenY)
                if (dist <= POI_MARKER_RADIUS + CLICK_TOLERANCE && dist < closestDist) {
                    closestDist = dist
                    closest = buildPoiInfo(poi)
                }
            }
        }

        setSelected(closest)

        // Tell the page which cell was clicked, for picking a kingdom or
        // region; null when the click opened a marker's card instead.
        if (closest) onPickArea?.(null)
        else if (onPickArea) {
            const mapX = (clickX - transform.x) / transform.scale
            const mapY = (clickY - transform.y) / transform.scale
            const { points } = model.graph
            let best = -1
            let bestDist = Infinity
            for (let i = 0; i < points.length; i++) {
                const d = (points[i][0] - mapX) ** 2 + (points[i][1] - mapY) ** 2
                if (d < bestDist) {
                    bestDist = d
                    best = i
                }
            }
            if (best !== -1) onPickArea(best)
        }
    }

    // The card is a snapshot, but its name and key follow the library, so
    // naming the place updates the open card.
    const selectedEntry = selected?.place ? places?.get(placeKey(selected.place.cell, selected.place.name)) : undefined

    return (
        <Container ref={containerRef}>
            <StyledCanvas
                ref={canvasRef}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerCancel}
                role="img"
                aria-label="Generated map. The named places on it are listed below."
            />
            {/* The map is pixels only; this gives screen readers the same places. */}
            <div className="ds-sr-only">
                <h2>Places on this map</h2>
                {renderOptions.showSettlements && settlements.length > 0 && (
                    <ul aria-label="Settlements">
                        {settlements.map((s) => (
                            <li key={`s-${s.cell}`}>
                                {shownName(s)}, {s.tier}
                            </li>
                        ))}
                    </ul>
                )}
                {renderOptions.showStates && politics.kingdoms.length > 0 && (
                    <ul aria-label="Kingdoms">
                        {politics.kingdoms.map((k) => (
                            <li key={`k-${k.id}`}>{kingdomName(k.id)}</li>
                        ))}
                    </ul>
                )}
                {renderOptions.showProvinces && provinces.provinces.length > 0 && (
                    <ul aria-label="Regions">
                        {provinces.provinces.map((p) => (
                            <li key={`p-${p.id}`}>{p.name}</li>
                        ))}
                    </ul>
                )}
                {renderOptions.showRegions && regions.regions.length > 0 && (
                    <ul aria-label="Cultures">
                        {regions.regions.map((r) => (
                            <li key={`r-${r.id}`}>{politics.cultures[r.id]?.name ?? r.name}</li>
                        ))}
                    </ul>
                )}
                {pointsOfInterest.length > 0 && (
                    <ul aria-label="Points of interest">
                        {pointsOfInterest.map((p) => (
                            <li key={`p-${p.cell}`}>
                                {p.name}, {POI_LABELS[p.type]}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            {generating && (
                <Generating role="status">
                    <LoaderCircle size={16} aria-hidden />
                    Generating…
                </Generating>
            )}
            {zoomButtons && (
                <ZoomButtons>
                    <ZoomButton aria-label="Zoom in" onClick={() => zoomBy(1.4)}>
                        <Plus size={18} aria-hidden />
                    </ZoomButton>
                    <ZoomButton aria-label="Zoom out" onClick={() => zoomBy(1 / 1.4)}>
                        <Minus size={18} aria-hidden />
                    </ZoomButton>
                </ZoomButtons>
            )}
            {selected && (
                <InfoPanel id="map-marker-card">
                    <InfoPanelHeader>
                        <div>
                            <InfoPanelTitle>{selectedEntry?.name ?? selected.title}</InfoPanelTitle>
                            <InfoPanelSubtitle>{selected.subtitle}</InfoPanelSubtitle>
                        </div>
                        <InfoPanelCloseButton onClick={() => setSelected(null)} aria-label="Close">
                            ✕
                        </InfoPanelCloseButton>
                    </InfoPanelHeader>
                    {selected.lines.map((line, i) => (
                        <InfoPanelLine key={i}>{line}</InfoPanelLine>
                    ))}
                    {selected.place && (
                        <InfoPanelPlace>
                            {selectedEntry ? (
                                <>
                                    <p>In your library as</p>
                                    <KeyedLink entry={selectedEntry} dense />
                                </>
                            ) : onNamePlace ? (
                                <Button type="button" onClick={() => selected.place && onNamePlace(selected.place)}>
                                    Name this place
                                </Button>
                            ) : (
                                namingHint && <p>{namingHint}</p>
                            )}
                        </InfoPanelPlace>
                    )}
                </InfoPanel>
            )}
        </Container>
    )
}
