import { generateMap, MapConfig, MapModel } from './generate'
import { createLayerPipeline, MapLayers } from './layers'
import { RenderOptions } from './renderOptions'
import { MapEdits } from './politics'
import { paintRegion, TerrainImage, TerrainRegion } from './terrainImage'

/*
 * Works out the map away from the page, so dragging, panning and typing never
 * wait for it. The page sends what it wants (see useGeneratedMap.ts); the
 * worker answers with the land, if that changed, and only the layers that
 * changed since its last answer. Asked again before it starts, it skips to
 * the newest request.
 */

export type MapRequest = {
    id: number
    config: MapConfig
    options: RenderOptions
    edits: MapEdits
    kept: number[]
    /** Work it out without sending it: the page already has this map. */
    warm?: boolean
}

/** The model as sent: its Delaunay helper is rebuilt on the page if asked for. */
export type SentModel = Omit<MapModel, 'graph'> & { graph: Omit<MapModel['graph'], 'delaunay'> }

/**
 * A sharp picture of part of the map, for a close view. Painted from the map
 * request `forId`; if a newer map has been asked for since, it's dropped.
 */
export type TileRequest = { kind: 'tile'; tileId: number; forId: number; region: TerrainRegion }

export type MapResponse =
    | { id: number; model?: SentModel; layers: Partial<MapLayers>; ms: number }
    | { id: number; error: string }
    | { tileId: number; forId: number; image: TerrainImage | null }

const scope = self as unknown as {
    onmessage: ((e: MessageEvent<MapRequest | TileRequest>) => void) | null
    postMessage: (message: MapResponse, transfer?: Transferable[]) => void
}

const pipeline = createLayerPipeline()
let model: MapModel | null = null
let configKey = ''
let modelSent = false
const sent = new Map<string, unknown>()

let next: MapRequest | null = null
let nextTile: TileRequest | null = null
let queued = false
// The map the worker last finished, and its layers, for painting tiles from.
let doneId = -1
let doneLayers: MapLayers | null = null
let doneOptions: RenderOptions | null = null

const queue = () => {
    // Wait a turn, so requests already queued behind this one replace it.
    if (!queued) {
        queued = true
        setTimeout(work, 0)
    }
}

const paintTile = (tile: TileRequest) => {
    if (!model || !doneLayers || !doneOptions || tile.forId !== doneId) {
        scope.postMessage({ tileId: tile.tileId, forId: tile.forId, image: null })
        return
    }
    const l = doneLayers
    const image = paintRegion(model, l.climate, l.lakeCells, doneOptions.showBiomes, l.shore, tile.region)
    scope.postMessage({ tileId: tile.tileId, forId: tile.forId, image }, [image.pixels.buffer, image.land.buffer])
}

const work = () => {
    queued = false
    // Maps come first: a tile of a map about to be replaced isn't wanted.
    if (!next && nextTile) {
        const tile = nextTile
        nextTile = null
        try {
            paintTile(tile)
        } catch (err) {
            console.error('Map tile:', err)
            scope.postMessage({ tileId: tile.tileId, forId: tile.forId, image: null })
        }
        return
    }
    const request = next
    next = null
    if (!request) return
    if (nextTile) queue()
    const started = performance.now()
    try {
        const key = JSON.stringify(request.config)
        if (!model || key !== configKey) {
            model = generateMap(request.config)
            configKey = key
            modelSent = false
        }
        const layers = pipeline(model, request.options, request.edits, new Set(request.kept))
        doneId = request.id
        doneLayers = layers
        doneOptions = request.options

        const changed: Partial<MapLayers> = {}
        for (const [name, value] of Object.entries(layers)) {
            if (sent.get(name) === value) continue
            sent.set(name, value)
            ;(changed as Record<string, unknown>)[name] = value
        }
        const newModel = !modelSent
        modelSent = true
        if (request.warm) return
        const { delaunay: _helper, ...graph } = model.graph
        void _helper
        scope.postMessage({
            id: request.id,
            model: newModel ? { ...model, graph } : undefined,
            layers: changed,
            ms: Math.round(performance.now() - started),
        })
    } catch (err) {
        scope.postMessage({ id: request.id, error: err instanceof Error ? err.message : String(err) })
    }
}

scope.onmessage = (e) => {
    const message = e.data
    if ('kind' in message) nextTile = message
    else next = message
    queue()
}
