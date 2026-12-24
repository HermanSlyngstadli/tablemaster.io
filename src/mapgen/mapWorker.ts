import { generateMap, MapConfig, MapModel } from './generate'
import { createLayerPipeline, MapLayers } from './layers'
import { RenderOptions } from './renderOptions'
import { MapEdits } from './politics'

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

export type MapResponse =
    | { id: number; model?: SentModel; layers: Partial<MapLayers>; ms: number }
    | { id: number; error: string }

const scope = self as unknown as {
    onmessage: ((e: MessageEvent<MapRequest>) => void) | null
    postMessage: (message: MapResponse) => void
}

const pipeline = createLayerPipeline()
let model: MapModel | null = null
let configKey = ''
let modelSent = false
const sent = new Map<string, unknown>()

let next: MapRequest | null = null
let queued = false

const work = () => {
    queued = false
    const request = next
    next = null
    if (!request) return
    const started = performance.now()
    try {
        const key = JSON.stringify(request.config)
        if (!model || key !== configKey) {
            model = generateMap(request.config)
            configKey = key
            modelSent = false
        }
        const layers = pipeline(model, request.options, request.edits, new Set(request.kept))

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
    next = e.data
    // Wait a turn, so requests already queued behind this one replace it.
    if (!queued) {
        queued = true
        setTimeout(work, 0)
    }
}
